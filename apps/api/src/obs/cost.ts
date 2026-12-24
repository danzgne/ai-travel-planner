/** USD per million tokens, so tokens times price is in micro-USD. Prompts here stay under 100k tokens. */
const PRICES: Readonly<Record<string, { input: number; output: number }>> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
};

/** Undefined for a model with no known price: a missing cost must not read as zero. */
export function costMicroUsd(model: string, usage: { inputTokens: number; outputTokens: number }) {
  const price = PRICES[model];
  if (!price) return undefined;
  const cost = usage.inputTokens * price.input + usage.outputTokens * price.output;
  return Math.round(cost * 100) / 100;
}
