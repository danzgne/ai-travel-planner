import { join } from "node:path";
import express, { type ErrorRequestHandler } from "express";
import type { Dataset } from "./data/dataset.ts";
import { placesRouter } from "./places/router.ts";
import { savePlans } from "./plans/save.ts";
import { createPlanStore } from "./plans/store.ts";
import type { AppDeps } from "./plans/types.ts";
import { sendNotFound, sendProblem } from "./problems.ts";

export type AppOptions = { webRoot?: string; data?: Dataset };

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

export function createApp(
  deps: AppDeps = {
    verifyToken: () => undefined,
    store: createPlanStore(),
    readPlaces: () => Promise.reject(new Error("Place data adapter is not configured")),
    readForecast: () => Promise.reject(new Error("Forecast adapter is not configured")),
  },
  options: AppOptions = {},
) {
  const app = express();

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  const v1 = express.Router();
  v1.use(savePlans(deps));
  v1.use((_req, res) => sendNotFound(res));
  v1.use(handleError);
  app.use("/v1", v1);

  const v2 = express.Router();
  if (options.data) v2.use(placesRouter(options.data));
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
