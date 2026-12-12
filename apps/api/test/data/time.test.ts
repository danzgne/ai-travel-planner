import { describe, expect, it } from "vitest";
import {
  formatClock,
  isRealDate,
  parseClock,
  vietnamTime,
  weekdayOf,
} from "../../src/data/time.ts";

describe("weekdayOf", () => {
  it("reads the weekday from the date itself", () => {
    expect(weekdayOf("2026-12-14")).toBe("mon");
    expect(weekdayOf("2026-12-15")).toBe("tue");
    expect(weekdayOf("2026-12-20")).toBe("sun");
  });

  it("refuses a date that does not exist", () => {
    expect(() => weekdayOf("2026-02-29")).toThrow(RangeError);
  });
});

describe("isRealDate", () => {
  it("accepts only real YYYY-MM-DD dates", () => {
    expect(isRealDate("2028-02-29")).toBe(true);
    expect(isRealDate("2026-02-29")).toBe(false);
    expect(isRealDate("2026-12-1")).toBe(false);
    expect(isRealDate("2026-12-14T00:00")).toBe(false);
  });
});

describe("parseClock", () => {
  it("reads HH:MM as minutes since midnight, up to 24:00", () => {
    expect(parseClock("00:00")).toBe(0);
    expect(parseClock("09:05")).toBe(545);
    expect(parseClock("23:59")).toBe(1439);
    expect(parseClock("24:00")).toBe(1440);
  });

  it("refuses anything else", () => {
    for (const bad of ["24:01", "26:00", "9:00", "12:60", ""]) {
      expect(parseClock(bad)).toBeNull();
    }
  });
});

describe("formatClock", () => {
  it("writes minutes since midnight as HH:MM", () => {
    expect(formatClock(0)).toBe("00:00");
    expect(formatClock(545)).toBe("09:05");
    expect(formatClock(1440)).toBe("24:00");
  });
});

describe("vietnamTime", () => {
  it("gives the date and time in Ho Chi Minh City, seven hours ahead of UTC", () => {
    expect(vietnamTime(new Date("2026-12-13T17:30:00Z"))).toEqual({
      date: "2026-12-14",
      time: "00:30",
    });
    expect(vietnamTime(new Date("2026-12-14T16:59:00Z"))).toEqual({
      date: "2026-12-14",
      time: "23:59",
    });
  });
});
