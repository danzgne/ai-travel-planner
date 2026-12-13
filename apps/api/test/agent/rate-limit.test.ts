import { describe, expect, it } from "vitest";
import { createRateLimiter } from "../../src/agent/rate-limit.ts";

const HOUR = 3_600_000;

function setup(limit = 2) {
  let ms = 0;
  const limiter = createRateLimiter({ limit, windowMs: HOUR, now: () => ms });
  const wait = (pause: number) => {
    ms += pause;
  };
  return { limiter, wait };
}

describe("createRateLimiter", () => {
  it("allows the limit of runs per account in the window, then says how long to wait", () => {
    const { limiter, wait } = setup();
    expect(limiter.take("u1")).toEqual({ ok: true });
    wait(10 * 60_000);
    expect(limiter.take("u1")).toEqual({ ok: true });
    expect(limiter.take("u1")).toEqual({ ok: false, retryAfterMs: 50 * 60_000 });
  });

  it("counts each account on its own", () => {
    const { limiter } = setup(1);
    expect(limiter.take("u1").ok).toBe(true);
    expect(limiter.take("u2").ok).toBe(true);
    expect(limiter.take("u1").ok).toBe(false);
  });

  it("lets a run through again once the oldest one leaves the window", () => {
    const { limiter, wait } = setup(1);
    limiter.take("u1");
    wait(HOUR - 1);
    expect(limiter.take("u1")).toEqual({ ok: false, retryAfterMs: 1 });
    wait(1);
    expect(limiter.take("u1")).toEqual({ ok: true });
  });

  it("does not count a refused run", () => {
    const { limiter, wait } = setup(1);
    limiter.take("u1");
    wait(HOUR / 2);
    limiter.take("u1");
    wait(HOUR / 2);
    expect(limiter.take("u1").ok).toBe(true);
  });
});
