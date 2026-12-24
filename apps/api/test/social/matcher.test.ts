import { describe, expect, it } from "vitest";
import type { ModelClient } from "../../src/agent/model.ts";
import { createMatcher, overlapMatch } from "../../src/social/matcher.ts";

function scripted(reply: () => unknown) {
  const prompts: string[] = [];
  const model: ModelClient = {
    name: "claude-haiku-5-5",
    complete({ prompt }) {
      prompts.push(prompt);
      return Promise.resolve({
        text: JSON.stringify(reply()),
        usage: { inputTokens: 10, outputTokens: 10 },
      });
    },
  };
  return { model, prompts };
}

describe("companion match", () => {
  it("scores with the model, from interests only, and asks once for the same pair", async () => {
    const { model, prompts } = scripted(() => ({
      matches: [
        { candidate: "candidate_2", score: 88.4, reason: "Cùng thích lịch sử." },
        { candidate: "candidate_9", score: 100, reason: "Không có thật." },
      ],
    }));
    const matcher = createMatcher(model);
    const others = [["food"], ["history", "art"]];
    const first = await matcher.match(["history"], others);
    expect(first[1]).toEqual({ score: 88, reason: "Cùng thích lịch sử.", source: "ai" });
    expect(first[0]?.source).toBe("overlap");
    expect(JSON.parse(prompts[0] ?? "")).toEqual({
      myInterests: ["history"],
      candidates: [
        { candidate: "candidate_1", interests: ["food"] },
        { candidate: "candidate_2", interests: ["history", "art"] },
      ],
    });
    await matcher.match(["history"], [["art", "history"]]);
    expect(prompts).toHaveLength(1);
  });

  it("falls back to the shared interests when the model fails or is missing", async () => {
    const down: ModelClient = { complete: () => Promise.reject(new Error("down")) };
    const seen: Record<string, unknown>[] = [];
    const [match] = await createMatcher(down).match(["art", "food"], [["food"]], (d) =>
      seen.push(d),
    );
    expect(match).toEqual({ score: 50, reason: "Có 1 sở thích chung.", source: "overlap" });
    expect(seen).toMatchObject([{ ok: false, outcome: "error" }]);
    expect(await createMatcher().match(["art"], [["art"]])).toMatchObject([{ score: 100 }]);
  });

  it("scores two empty profiles 0", () => {
    expect(overlapMatch([], []).score).toBe(0);
  });
});
