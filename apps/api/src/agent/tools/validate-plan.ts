import { validatePlan as validate } from "../../rules/index.ts";
import { defineTool, ok, stopsArgs, toStops } from "./define.ts";

export const validatePlan = defineTool("validate_plan", stopsArgs, ({ trip, data }, args) =>
  ok({ violations: validate(toStops(trip, args.stops), trip, data) }),
);
