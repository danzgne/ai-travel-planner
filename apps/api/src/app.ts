import { join } from "node:path";
import express, { type ErrorRequestHandler, type Response } from "express";
import type { Dataset } from "./data/dataset.ts";
import { authRouter } from "./auth/router.ts";
import { invitesRouter } from "./groups/invites.ts";
import { groupsRouter } from "./groups/router.ts";
import { plansRouter } from "./plans-v2/router.ts";
import { HOLIDAYS } from "./data/holidays.ts";
import { createAlertWatcher, type AlertWatcher } from "./obs/alerts.ts";
import { logRequests, requestIds } from "./obs/http.ts";
import { createLogger, errorText, type Logger } from "./obs/logger.ts";
import { obsRouter } from "./obs/router.ts";
import { requireUser } from "./auth/require-user.ts";
import { reportsRouter } from "./reports/router.ts";
import { companionsRouter } from "./social/companions.ts";
import { createMatcher, type Matcher } from "./social/matcher.ts";
import { postsRouter } from "./social/posts.ts";
import { visitsRouter } from "./visits/router.ts";
import { proposalsRouter } from "./proposals/router.ts";
import { runsRouter } from "./runs/router.ts";
import { tripsRouter } from "./trips/router.ts";
import { placesRouter } from "./places/router.ts";
import { profileRouter } from "./profile/router.ts";
import { sendNotFound, sendProblem } from "./problems.ts";
import type { Agent } from "./shared/types.ts";
import type { Store } from "./store/types.ts";

export type AppOptions = {
  webRoot?: string;
  data?: Dataset;
  store?: Store;
  agent?: Agent;
  now?: () => Date;
  publicUrl?: string;
  logger?: Logger;
  alerts?: AlertWatcher;
  matcher?: Matcher;
  commit?: string;
  spendCapUsd?: number;
};

const DEFAULT_SPEND_CAP_USD = 5;

const errorHandler =
  (logger: Logger): ErrorRequestHandler =>
  (error: unknown, _req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    if (error instanceof URIError && "status" in error && error.status === 400) {
      sendNotFound(res);
      return;
    }
    logUnhandled(logger, error, res);
    sendProblem(res, "internal", "The request could not be completed.");
  };

function logUnhandled(logger: Logger, error: unknown, res: Response) {
  const frames = error instanceof Error ? (error.stack ?? "").split("\n").slice(1, 6) : [];
  logger.log("error", "request.unhandled", requestIds(res), {
    error: errorText(error),
    stack: frames.map((frame) => frame.trim()),
  });
}

// Last resort for requests outside /v2 (for example a malformed URI): Express's own final handler
// prints a stack and server paths unless NODE_ENV=production, which Render does not set.
const finalHandler =
  (logger: Logger): ErrorRequestHandler =>
  (error: unknown, _req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    const raw = (error as { status?: unknown; statusCode?: unknown } | null) ?? {};
    const given = typeof raw.status === "number" ? raw.status : raw.statusCode;
    const status = typeof given === "number" && given >= 400 && given < 500 ? given : 500;
    if (status === 500) logUnhandled(logger, error, res);
    res
      .status(status)
      .type("text/plain")
      .send(status === 500 ? "Internal error" : "Bad request");
  };

export function createApp(options: AppOptions = {}) {
  const app = express();
  // One proxy hop (Render), so req.protocol is https there.
  app.set("trust proxy", 1);

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  const { data, store, now = () => new Date() } = options;
  const logger = options.logger ?? createLogger({ store, now });
  const startedAt = now().toISOString();
  app.get("/version", (_req, res) => {
    res.json({ commit: options.commit ?? "unknown", startedAt });
  });

  const v2 = express.Router();
  v2.use(logRequests(logger));
  v2.get("/holidays", (_req, res) => {
    res.json({ holidays: HOLIDAYS });
  });
  if (data) v2.use(placesRouter(data));
  // The C routers need both; the server always passes both.
  if (data && store) {
    const alerts = options.alerts ?? createAlertWatcher({ store, logger, now });
    const capMicroUsd = (options.spendCapUsd ?? DEFAULT_SPEND_CAP_USD) * 1_000_000;
    v2.get("/me", requireUser(store, now), async (_req, res) => {
      const userId = res.locals.userId as string;
      res.json({ userId, role: (await store.roleOf(userId)) ?? "member" });
    });
    v2.use(authRouter(store, now));
    v2.use(profileRouter(store, data, now));
    v2.use(groupsRouter(store, now));
    v2.use(invitesRouter(store, now, options.publicUrl));
    v2.use(tripsRouter(store, data, now, logger));
    v2.use(proposalsRouter({ store, data, now, logger, alerts, agent: options.agent }));
    v2.use(plansRouter(store, data, now, logger));
    v2.use(runsRouter(store, now));
    v2.use(reportsRouter(store, now, logger));
    v2.use(visitsRouter(store, data, now));
    v2.use(postsRouter(store, data, now, logger));
    v2.use(companionsRouter({ store, now, logger, matcher: options.matcher ?? createMatcher() }));
    v2.use(obsRouter({ store, logger, now, capMicroUsd }));
  }
  v2.use((_req, res) => sendNotFound(res));
  v2.use(errorHandler(logger));
  app.use("/v2", v2);

  const { webRoot } = options;
  if (webRoot) {
    app.use(express.static(webRoot));
    app.get("/{*path}", (_req, res) => {
      res.sendFile(join(webRoot, "index.html"));
    });
  }

  app.use(finalHandler(logger));

  return app;
}
