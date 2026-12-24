import type { LogLine } from "../store/types.ts";

/** Reads a line's `data`, which is JSON from the store and so has no static shape. */
export const num = (line: LogLine, key: string) => {
  const value = line.data[key];
  return typeof value === "number" ? value : 0;
};
export const text = (line: LogLine, key: string) => {
  const value = line.data[key];
  return typeof value === "string" ? value : undefined;
};
export const texts = (line: LogLine, key: string) => {
  const value = line.data[key];
  return Array.isArray(value) ? value.filter((v) => typeof v === "string") : [];
};
