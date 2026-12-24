import { randomUUID } from "node:crypto";
import type { RequestHandler, Response } from "express";
import { isUuid } from "../ids.ts";
import type { LogIds } from "../store/types.ts";
import type { Logger } from "./logger.ts";

const ID_PARAMS = ["tripId", "runId", "proposalId", "planId", "groupId"] as const;

const idsOf = (res: Response) => (res.locals.logIds ??= {}) as LogIds;

/** Adds ids to every later line of this request, its `http.request` line included. */
export const tagRequest = (res: Response, ids: LogIds): LogIds => Object.assign(idsOf(res), ids);

export const requestIds = (res: Response): LogIds => ({ ...idsOf(res) });

/** One line per request, with the route pattern and never the raw URL: an invite URL is a secret. */
export function logRequests(logger: Logger): RequestHandler {
  return (req, res, next) => {
    const started = performance.now();
    const requestId = randomUUID();
    tagRequest(res, { requestId });
    res.set("X-Request-Id", requestId);
    res.on("finish", () => {
      const route = req.route as { path?: unknown } | undefined;
      const ids: LogIds = {};
      for (const name of ID_PARAMS) {
        const value = req.params[name];
        if (typeof value === "string" && isUuid(value)) ids[name] = value;
      }
      logger.log(
        res.statusCode >= 500 ? "warn" : "info",
        "http.request",
        { ...ids, ...requestIds(res) },
        {
          method: req.method,
          route: typeof route?.path === "string" ? `/v2${route.path}` : "unmatched",
          status: res.statusCode,
          durationMs: Math.round(performance.now() - started),
        },
      );
    });
    next();
  };
}
