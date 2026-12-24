import express from "express";
import { requireUser } from "../auth/require-user.ts";
import { readJsonObject, sendIssues } from "../body.ts";
import type { Dataset } from "../data/dataset.ts";
import { isRealDate, parseClock, vietnamTime } from "../data/time.ts";
import { isUuid } from "../ids.ts";
import { sendNotFound } from "../problems.ts";
import { tagRequest } from "../obs/http.ts";
import type { Logger } from "../obs/logger.ts";
import type { Store } from "../store/types.ts";

const MAX_VND = 1_000_000_000;
const MAX_DATES = 7;

type Issue = { path: PropertyKey[]; message: string };
const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function datesIssues(dates: unknown, asOf: string): Issue[] {
  if (!Array.isArray(dates) || dates.length < 1 || dates.length > MAX_DATES) {
    return [{ path: ["dates"], message: `Send 1 to ${MAX_DATES} dates.` }];
  }
  const seen = new Set<unknown>();
  return dates.flatMap((date: unknown, i): Issue[] => {
    const path = ["dates", i];
    if (typeof date !== "string" || !isRealDate(date)) {
      return [{ path, message: "Use a real date as YYYY-MM-DD." }];
    }
    if (date < asOf) return [{ path, message: `Use ${asOf} or a later date.` }];
    if (seen.has(date)) return [{ path, message: "This date is already in the list." }];
    seen.add(date);
    return [];
  });
}

function hoursIssues(hours: unknown): Issue[] {
  if (!isObject(hours)) return [{ path: ["hours"], message: "Send { from, to } as HH:MM." }];
  const clock = (key: "from" | "to") => {
    const value = hours[key];
    return typeof value === "string" ? parseClock(value) : null;
  };
  const from = clock("from");
  const to = clock("to");
  const issues: Issue[] = [];
  if (from === null) issues.push({ path: ["hours", "from"], message: "Use HH:MM." });
  if (to === null) issues.push({ path: ["hours", "to"], message: "Use HH:MM." });
  if (from !== null && to !== null && from >= to) {
    issues.push({ path: ["hours"], message: "Hours must start before they end." });
  }
  return issues;
}

function amountIssues(groupId: unknown, amount: unknown): Issue[] {
  if (typeof groupId === "string") {
    return amount === undefined || amount === null
      ? []
      : [{ path: ["amountVnd"], message: "A group trip takes its budget from the group." }];
  }
  const ok =
    typeof amount === "number" && Number.isInteger(amount) && amount >= 0 && amount <= MAX_VND;
  return ok
    ? []
    : [{ path: ["amountVnd"], message: "Use a whole number of dong from 0 to 1,000,000,000." }];
}

export function tripsRouter(store: Store, data: Dataset, now: () => Date, logger: Logger) {
  const router = express.Router();
  const signedIn = requireUser(store, now);

  router.post("/trips", signedIn, async (req, res) => {
    const body = await readJsonObject(req, res);
    if (!body) return;
    const userId = res.locals.userId as string;
    const asOf = vietnamTime(now()).date;
    const { groupId, dates, hours, startingPoint, amountVnd } = body;
    const issues: Issue[] = [
      ...(groupId === null || typeof groupId === "string"
        ? []
        : [{ path: ["groupId"], message: "Send a group id, or null for an individual trip." }]),
      ...datesIssues(dates, asOf),
      ...hoursIssues(hours),
      ...(typeof startingPoint === "string" && data.place(startingPoint)
        ? []
        : [{ path: ["startingPoint"], message: "Use the id of a place." }]),
      ...amountIssues(groupId, amountVnd),
    ];
    if (issues.length > 0) return sendIssues(res, issues);

    const group = groupId as string | null;
    if (group !== null && !(isUuid(group) && (await store.isMember(group, userId)))) {
      return sendNotFound(res);
    }
    const { from, to } = hours as { from: string; to: string };
    const trip = await store.createTrip({
      authorId: userId,
      groupId: group,
      asOf,
      dates: dates as string[],
      hours: { from, to },
      startingPoint: startingPoint as string,
      amountVnd: group === null ? (amountVnd as number) : null,
    });
    const ids = tagRequest(res, {
      tripId: trip.id,
      ...(trip.groupId && { groupId: trip.groupId }),
    });
    const { hours: open, amountVnd: budget } = trip;
    logger.log("info", "trip.created", ids, {
      dates: trip.dates,
      hours: open,
      startingPoint: trip.startingPoint,
      ...(budget !== null && { amountVnd: budget }),
    });
    res.status(201).json(trip);
  });

  router.get<{ tripId: string }>("/trips/:tripId", signedIn, async (req, res) => {
    const { tripId } = req.params;
    const userId = res.locals.userId as string;
    const trip = isUuid(tripId) ? await store.trip(tripId) : undefined;
    if (!trip) return sendNotFound(res);
    const visible =
      trip.authorId === userId ||
      (trip.groupId !== null &&
        (await store.isMember(trip.groupId, userId)) &&
        (await store.hasSavedPlan(trip.id)));
    if (!visible) return sendNotFound(res);
    res.json(trip);
  });

  return router;
}
