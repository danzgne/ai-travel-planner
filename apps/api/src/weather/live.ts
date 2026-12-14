// Placeholder until the live forecast is implemented: every call throws.
export type LiveRain = {
  refresh(): Promise<void>;
  rain(date: string): readonly (number | null)[] | undefined;
};

export function parseOpenMeteo(raw: unknown): Map<string, (number | null)[]> {
  void raw;
  throw new Error("not implemented");
}

export function createLiveRain(options: {
  fetch: (url: string, init: { signal: AbortSignal }) => Promise<Response>;
}): LiveRain {
  void options;
  throw new Error("not implemented");
}

export function withLiveRain(
  data: import("../data/dataset.ts").Dataset,
  live: LiveRain,
): import("../data/dataset.ts").Dataset {
  void live;
  return data;
}
