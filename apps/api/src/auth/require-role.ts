import type { RequestHandler } from "express";
import { sendProblem } from "../problems.ts";
import type { Role, Store } from "../store/types.ts";

/** Goes after `requireUser`. The role is read on every request, so a change applies at once. */
export function requireRole(store: Store, ...roles: readonly Role[]): RequestHandler {
  return async (_req, res, next) => {
    const role = await store.roleOf(res.locals.userId as string);
    if (role && roles.includes(role)) return next();
    sendProblem(res, "not-allowed", "This account's role cannot do this.");
  };
}
