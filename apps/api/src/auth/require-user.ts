import type { RequestHandler } from "express";
import { sendProblem } from "../problems.ts";
import type { Store } from "../store/types.ts";
import { bearerToken, hashToken } from "./tokens.ts";

/** Sets `res.locals.userId`, or answers `401 unauthenticated`. */
export function requireUser(store: Store, now: () => Date): RequestHandler {
  return async (req, res, next) => {
    const token = bearerToken(req);
    const userId = token ? await store.sessionUser(hashToken(token), now()) : undefined;
    if (userId === undefined) {
      res.set("WWW-Authenticate", "Bearer");
      sendProblem(res, "unauthenticated", "A valid bearer token is required.");
      return;
    }
    res.locals.userId = userId;
    next();
  };
}
