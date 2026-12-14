import { afterAll, describe, expect, it } from "vitest";
import { tripRequestOf } from "../../src/trips/trip-request.ts";
import type { Store } from "../../src/store/types.ts";
import { closeStores, stores } from "../stores.ts";

afterAll(closeStores);

const base = {
  asOf: "2026-12-14",
  dates: ["2026-12-14"],
  hours: { from: "08:00", to: "20:00" },
  startingPoint: "p1",
};

async function user(store: Store, name: string, interests: string[]) {
  const created = await store.createUser({
    email: `${name}${Math.random()}@example.com`,
    passwordHash: "x",
    displayName: name,
  });
  if (!created) throw new Error("user");
  await store.updateProfile(created.id, { displayName: name, interests });
  return created.id;
}

describe.each(stores)("tripRequestOf ($name)", (entry) => {
  it("an individual trip: the author alone, no cap, the amount, interests by id", async () => {
    const store = await entry.make();
    const author = await user(store, "An", ["food", "art"]);
    const trip = await store.createTrip({
      ...base,
      authorId: author,
      groupId: null,
      amountVnd: 900,
    });

    expect(await tripRequestOf(store, trip)).toEqual({
      id: trip.id,
      asOf: "2026-12-14",
      dates: ["2026-12-14"],
      hours: { from: "08:00", to: "20:00" },
      startingPoint: "p1",
      members: [{ id: author, capVnd: null }],
      budget: { kind: "individual", amountVnd: 900 },
      interests: { [author]: ["food", "art"] },
    });
  });

  it("a group trip: every member in join order with the cap, and the group total", async () => {
    const store = await entry.make();
    const owner = await user(store, "An", ["food"]);
    const other = await user(store, "Bình", ["music"]);
    const group = await store.createGroup({ name: "g", totalVnd: 5_000_000, ownerId: owner });
    await store.addMember(group.id, other);
    await store.setCap(group.id, other, 700_000);
    const trip = await store.createTrip({
      ...base,
      authorId: owner,
      groupId: group.id,
      amountVnd: null,
    });

    const request = await tripRequestOf(store, trip);
    expect(request.members).toEqual([
      { id: owner, capVnd: null },
      { id: other, capVnd: 700_000 },
    ]);
    expect(request.budget).toEqual({ kind: "group", totalVnd: 5_000_000 });
    expect(request.interests).toEqual({ [owner]: ["food"], [other]: ["music"] });
  });

  it("reads a cap and the total changed after the trip was created", async () => {
    const store = await entry.make();
    const owner = await user(store, "An", []);
    const group = await store.createGroup({ name: "g", totalVnd: 5_000_000, ownerId: owner });
    const trip = await store.createTrip({
      ...base,
      authorId: owner,
      groupId: group.id,
      amountVnd: null,
    });
    expect((await tripRequestOf(store, trip)).members[0]?.capVnd).toBeNull();

    await store.setCap(group.id, owner, 300_000);
    await store.updateGroup(group.id, { totalVnd: 2_000_000 });

    const request = await tripRequestOf(store, trip);
    expect(request.members[0]?.capVnd).toBe(300_000);
    expect(request.budget).toEqual({ kind: "group", totalVnd: 2_000_000 });
  });

  it("returns the trip's date as the plain YYYY-MM-DD it was stored as", async () => {
    const store = await entry.make();
    const author = await user(store, "An", []);
    const trip = await store.createTrip({ ...base, authorId: author, groupId: null, amountVnd: 1 });
    expect((await store.trip(trip.id))?.asOf).toBe("2026-12-14");
  });
});
