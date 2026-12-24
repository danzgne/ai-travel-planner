import { describe, expect, it } from "vitest";
import { createAgent } from "../../src/agent/agent.ts";
import type { ModelClient } from "../../src/agent/model.ts";
import { runTool } from "../../src/agent/tools/index.ts";
import { createDataset } from "../../src/data/dataset.ts";
import { holidayHoursUnsure } from "../../src/data/holidays.ts";
import type { TripRequest } from "../../src/shared/types.ts";
import { rawItem, rawPlace, week } from "../places/fixture.ts";

const always = week(
  Object.fromEntries(
    ["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((d) => [d, [["08:00", "20:00"]]]),
  ),
);
const ids = ["a", "b", "c", "s"];
const data = createDataset({
  places: ids.map((id) =>
    rawPlace(id, {
      opening_hours: always,
      opening_hours_note: id === "a" ? "Mở hằng ngày; có thể thay đổi dịp lễ." : null,
    }),
  ),
  menuItems: ids.map((id) => rawItem(`${id}-m`, id, 0)),
  travelTimes: { place_ids: ids, minutes: ids.map(() => ids.map(() => 5)) },
  weather: { days: {} },
});
const trip: TripRequest = {
  id: "t",
  asOf: "2026-12-24",
  dates: ["2027-01-01"],
  hours: { from: "08:00", to: "18:00" },
  startingPoint: "s",
  members: [{ id: "u-1", capVnd: null }],
  budget: { kind: "individual", amountVnd: 500_000 },
  interests: { "u-1": ["history"] },
};

async function shortlisted(request: TripRequest) {
  const prompts: string[] = [];
  const model: ModelClient = {
    complete({ prompt }) {
      prompts.push(prompt);
      return Promise.resolve({
        text: JSON.stringify({ places: [] }),
        usage: { inputTokens: 1, outputTokens: 1 },
      });
    },
  };
  const { run } = await createAgent({ data, model, now: () => 0 }).propose(request);
  const prompt = JSON.parse(prompts[0] ?? "{}") as {
    places: { id: string }[];
    publicHolidays?: { date: string; name: string }[];
  };
  return { ids: prompt.places.map((p) => p.id), holidays: prompt.publicHolidays, run };
}

describe("public holidays", () => {
  it("get_weather names the holiday, beyond the forecast too", () => {
    expect(runTool({ trip, data }, "get_weather", { date: "2027-01-01" })).toEqual({
      ok: true,
      value: { date: "2027-01-01", holiday: "Tết Dương lịch", forecast: false },
    });
  });

  it("tells the model, and puts places whose holiday hours are unsure last", async () => {
    const holiday = await shortlisted(trip);
    expect(holiday.run.toolCalls[0]).toMatchObject({ tool: "get_weather" });
    expect(holiday.holidays).toEqual([{ date: "2027-01-01", name: "Tết Dương lịch" }]);
    expect(holiday.ids).toEqual(["b", "c", "a"]);
    const plain = await shortlisted({ ...trip, dates: ["2027-01-04"] });
    expect(plain.holidays).toBeUndefined();
    expect(plain.ids).toEqual(["a", "b", "c"]);
  });

  it("reads the checked notes: open on holidays is not unsure", () => {
    expect(holidayHoursUnsure("Mở hằng ngày kể cả cuối tuần và ngày lễ.")).toBe(false);
    expect(holidayHoursUnsure("Lượt vào cuối lúc 20:45; giờ dịp Tết có thể khác.")).toBe(true);
    expect(holidayHoursUnsure(null)).toBe(false);
  });

  it("puts places a member has already visited after the new ones", async () => {
    const seen = await shortlisted({
      ...trip,
      dates: ["2027-01-04"],
      visited: { "u-1": ["a"] },
    });
    expect(seen.ids).toEqual(["b", "c", "a"]);
  });
});
