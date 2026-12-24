import { randomUUID } from "node:crypto";
import type { Store } from "../store/types.ts";
import type { Logger } from "./logger.ts";
import { errorText } from "./logger.ts";
import { ALERT_WINDOW_MS, RUN_ENDS, SLO, sloOf } from "./slo.ts";

export const ALERT_EVENTS = ["alert.fired", "alert.resolved"] as const;
export type Notify = (message: string) => Promise<void>;
export type AlertWatcher = { check(): Promise<void> };

const percent = (share: number | null) =>
  share === null ? "no runs" : `${Math.round(share * 100)}%`;

/** Posts `{ content }`, the body a Discord webhook takes. */
export function webhookNotifier(url: string, send: typeof fetch = fetch): Notify {
  return async (message) => {
    const res = await send(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: message }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`the webhook answered ${res.status}`);
  };
}

type WatcherOptions = {
  store: Store;
  logger: Logger;
  now: () => Date;
  notify?: Notify;
};

/** Fires once when the last hour falls below the target, and resolves once when it is back. */
export function createAlertWatcher({ store, logger, now, notify }: WatcherOptions): AlertWatcher {
  let queue = Promise.resolve();

  async function evaluate() {
    await logger.flush();
    const since = new Date(now().getTime() - ALERT_WINDOW_MS);
    const [ends, history] = await Promise.all([
      store.logs({ events: RUN_ENDS, since, limit: 10_000 }),
      store.logs({ events: ALERT_EVENTS, limit: 1 }),
    ]);
    const state = sloOf(ends);
    const last = history[0];
    const firing = last?.event === "alert.fired";
    if (state.met === !firing) return;

    const alertId = firing ? (last.ids.alertId ?? randomUUID()) : randomUUID();
    const summary = `${state.good}/${state.total} agent runs in the last hour returned a plan within ${SLO.seconds} s (${percent(state.share)}, target ${SLO.target * 100}%)`;
    const message = state.met
      ? `RESOLVED plan-time SLO: ${summary}`
      : `FIRING plan-time SLO: ${summary}`;
    let notified = false;
    let error: string | undefined;
    if (notify) {
      try {
        await notify(`${message}. ${now().toISOString()}, alert ${alertId}`);
        notified = true;
      } catch (cause) {
        error = errorText(cause);
      }
    }
    logger.log(
      state.met ? "info" : "error",
      state.met ? "alert.resolved" : "alert.fired",
      { alertId },
      { slo: "plan-time", ...state, message, notified, ...(error && { error }) },
    );
    await logger.flush();
  }

  return {
    // One at a time: two runs that end together must not both fire.
    check() {
      queue = queue.then(evaluate).catch((error: unknown) => {
        logger.log("error", "alert.check-failed", {}, { error: errorText(error) });
      });
      return queue;
    },
  };
}
