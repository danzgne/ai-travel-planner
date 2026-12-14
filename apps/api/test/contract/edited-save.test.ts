import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDataset } from "../../src/data/dataset.ts";
import type { Stop } from "../../src/shared/types.ts";
import type { Store } from "../../src/store/types.ts";
import { rawItem, rawPlace, week } from "../places/fixture.ts";
import { expectProblem, stopAt, world, type World } from "../plans/fixture.ts";
import { as } from "../trips/fixture.ts";
import { closeStores, stores } from "../stores.ts";

afterAll(closeStores);

const every = (period: [string, string][]) =>
  week(
    Object.fromEntries(["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((d) => [d, period])),
  );

// p1 is the start point. p2 has a lunch break. p3 is outdoors. 2026-12-14 has rain 70% at 10:00.
const rainAt10 = Array.from({ length: 24 }, () => 0);
rainAt10[10] = 70;
const localData = createDataset({
  places: [
    rawPlace("p1", { opening_hours: every([["08:00", "20:00"]]) }),
    rawPlace("p2", {
      opening_hours: every([
        ["08:00", "11:30"],
        ["13:00", "17:00"],
      ]),
    }),
    rawPlace("p3", {
      indoor_outdoor: "outdoor",
      opening_hours: every([["08:00", "17:00"]]),
    }),
  ],
  menuItems: [
    rawItem("p1-m1", "p1", 50000),
    rawItem("p2-m1", "p2", 30000),
    rawItem("p3-m1", "p3", 0),
  ],
  travelTimes: {
    place_ids: ["p1", "p2", "p3"],
    minutes: [
      [0, 30, 5],
      [30, 0, 5],
      [5, 5, 0],
    ],
  },
  weather: { days: { "2026-12-14": { rain: rainAt10 } } },
});

describe.each(stores)("save of an edited schedule ($name)", (entry) => {
  let w: World;
  let real: Store;

  beforeAll(async () => {
    real = await entry.make();
    w = world(real, localData);
  });

  /** An owner with a cap of 300000 and a member with a cap of 60000 on one group trip, plus a draft plan. */
  async function crewWithCaps() {
    const crew = await w.crew();
    await request(w.app)
      .put(`/v2/groups/${crew.groupId}/members/${crew.owner.id}/spending-cap`)
      .set(as(crew.owner.token))
      .send({ capVnd: 300_000 });
    await request(w.app)
      .put(`/v2/groups/${crew.groupId}/members/${crew.member.id}/spending-cap`)
      .set(as(crew.member.token))
      .send({ capVnd: 60_000 });
    return crew;
  }

  /** PUT the stops at the plan's current revision, then POST save with the returned revision. */
  async function editAndSave(
    owner: { token: string },
    planId: string,
    revision: number,
    stops: Stop[],
  ) {
    const edit = await w.put(owner.token, `/v2/plans/${planId}`, { revision, stops });
    expect(edit.status).toBe(200);
    const saved = (edit.body as { revision: number }).revision;
    return w.save(owner.token, planId, { revision: saved });
  }

  async function expectOtherMemberBlind(
    member: { token: string },
    planId: string,
    groupId: string,
  ) {
    expectProblem(await w.get(member.token, `/v2/plans/${planId}`), "not-found", 404);
    const list = await w.get(member.token, `/v2/groups/${groupId}/plans`);
    expect(list.status).toBe(200);
    expect(list.body).toEqual({ plans: [] });
  }

  const cases: {
    name: string;
    stops: (ids: { owner: string; member: string }) => Stop[];
    code: string;
    pointer: string;
  }[] = [
    {
      name: "closed",
      stops: ({ owner, member }) => [
        stopAt([owner, member], {
          place: "p2",
          start: "11:00",
          end: "12:00",
          items: [{ item: "p2-m1", qty: 1, for: [owner, member] }],
        }),
      ],
      code: "closed",
      pointer: "/stops/0",
    },
    {
      name: "over-member-limit",
      stops: ({ owner, member }) => [
        stopAt([owner, member], {
          items: [{ item: "p1-m1", qty: 2, for: [owner, member] }],
        }),
      ],
      code: "over-member-limit",
      pointer: "/spending/members/1",
    },
    {
      name: "travel-time",
      stops: ({ owner, member }) => [
        stopAt([owner, member]),
        stopAt([owner, member], {
          place: "p2",
          start: "10:10",
          end: "11:00",
          items: [{ item: "p2-m1", qty: 1, for: [owner, member] }],
        }),
      ],
      code: "travel-time",
      pointer: "/stops/1",
    },
    {
      name: "unknown-place",
      stops: ({ owner, member }) => [
        stopAt([owner, member], {
          place: "p999",
          items: [{ item: "p1-m1", qty: 1, for: [owner, member] }],
        }),
      ],
      code: "unknown-place",
      pointer: "/stops/0/place",
    },
    {
      name: "unknown-item",
      stops: ({ owner, member }) => [
        stopAt([owner, member], {
          items: [{ item: "p999-m1", qty: 1, for: [owner, member] }],
        }),
      ],
      code: "unknown-item",
      pointer: "/stops/0/items/0/item",
    },
    {
      name: "rain",
      stops: ({ owner, member }) => [
        stopAt([owner, member], {
          place: "p3",
          start: "10:00",
          end: "11:00",
          items: [{ item: "p3-m1", qty: 1, for: [owner, member] }],
        }),
      ],
      code: "rain",
      pointer: "/stops/0",
    },
  ];

  it.each(cases)("refuses an edited schedule that breaks $name, and shares nothing", async (c) => {
    const { owner, member, groupId, planId } = await crewWithCaps();
    const stops = c.stops({ owner: owner.id, member: member.id });
    const res = await editAndSave(owner, planId, 1, stops);
    const body = expectProblem(res, "plan-invalid", 422) as unknown as {
      violations: { code: string; pointer: string }[];
    };
    expect(body.violations).toContainEqual(
      expect.objectContaining({ code: c.code, pointer: c.pointer }),
    );
    await expectOtherMemberBlind(member, planId, groupId);
  });

  it("control: a valid edit saves once, and a repeat of the same revision replays", async () => {
    const { owner, member, groupId, planId } = await crewWithCaps();
    const stops = [
      stopAt([owner.id, member.id], {
        items: [{ item: "p1-m1", qty: 1, for: [owner.id, member.id] }],
      }),
    ];
    const first = await editAndSave(owner, planId, 1, stops);
    expect(first.status).toBe(200);
    expect(first.get("Idempotent-Replayed")).toBeUndefined();
    expect((first.body as { status: string }).status).toBe("saved");

    const replay = await w.save(owner.token, planId, { revision: 2 });
    expect(replay.status).toBe(200);
    expect(replay.get("Idempotent-Replayed")).toBe("true");

    const list = await w.get(member.token, `/v2/groups/${groupId}/plans`);
    expect((list.body as { plans: unknown[] }).plans).toHaveLength(1);
    expect((await w.get(member.token, `/v2/plans/${planId}`)).status).toBe(200);
  });
});
