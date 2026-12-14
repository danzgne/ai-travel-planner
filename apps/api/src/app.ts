import { join } from "node:path";
import express, { type ErrorRequestHandler } from "express";
import type { Dataset } from "./data/dataset.ts";
import { authRouter } from "./auth/router.ts";
import { invitesRouter } from "./groups/invites.ts";
import { groupsRouter } from "./groups/router.ts";
import { plansRouter } from "./plans-v2/router.ts";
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
};

const handleError: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  if (error instanceof URIError && "status" in error && error.status === 400) {
    sendNotFound(res);
    return;
  }
  sendProblem(res, "internal", "The request could not be completed.");
};

export function createApp(options: AppOptions = {}) {
  const app = express();
  // One proxy hop (Render), so req.protocol is https there.
  app.set("trust proxy", 1);

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  const v2 = express.Router();
  const { data, store, now = () => new Date() } = options;
  if (data) v2.use(placesRouter(data));
  // The C routers need both; the server always passes both.
  if (data && store) {
    v2.use(authRouter(store, now));
    v2.use(profileRouter(store, data, now));
    v2.use(groupsRouter(store, now));
    v2.use(invitesRouter(store, now, options.publicUrl));
    v2.use(tripsRouter(store, data, now));
    v2.use(proposalsRouter(store, data, now, options.agent));
    v2.use(plansRouter(store, data, now));
    v2.use(runsRouter(store, now));
  }
  v2.use((_req, res) => sendNotFound(res));
  v2.use(handleError);
  app.use("/v2", v2);

  const { webRoot } = options;
  if (webRoot) {
    app.use(express.static(webRoot));
    app.get("/{*path}", (_req, res) => {
      res.sendFile(join(webRoot, "index.html"));
    });
  }

  return app;
}
