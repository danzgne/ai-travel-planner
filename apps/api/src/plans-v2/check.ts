import type { Dataset } from "../data/dataset.ts";
import { validatePlan } from "../rules/index.ts";
import type { Stop, TripRequest, Violation } from "../shared/types.ts";
import type { LogLevel } from "../store/types.ts";

type Check = {
  stops: readonly Stop[];
  request: TripRequest;
  data: Dataset;
  where: "confirm" | "save";
  log: (level: LogLevel, event: string, data: Record<string, unknown>) => void;
};

/** The backend's own validator run, with its line in the log. */
export function checkPlan({ stops, request, data, where, log }: Check): Violation[] {
  const started = performance.now();
  const violations = validatePlan(stops, request, data);
  log(violations.length > 0 ? "warn" : "info", "validator.run", {
    where,
    durationMs: Math.round((performance.now() - started) * 100) / 100,
    ok: violations.length === 0,
    violations: violations.map((v) => v.code),
  });
  return violations;
}
