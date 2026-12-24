# Logs, traces, metrics and the alert: contract, version 1

AI Travel Planner · 24 Dec 2026

The team and the markers must be able to answer "what happened to this plan" from the deployed app. Every line the API logs is one JSON object on stdout and one row in `log_lines`; the trace, the dashboard, the planning sessions and the alert history are all read from those rows, so they cannot disagree with the logs. Conventions are those of `README.md`.

## 1. A log line

```json
{
  "time": "2026-12-24T05:16:08.785Z",
  "level": "info",
  "service": "api",
  "event": "tool.call",
  "requestId": "80f8...",
  "runId": "c23d...",
  "tripId": "510e...",
  "seq": 1,
  "tool": "get_weather",
  "startMs": 0,
  "durationMs": 0.03,
  "ok": true
}
```

`time` (UTC), `level` (`info`, `warn`, `error`), `service` and `event` are always there. Ids that apply are among `requestId`, `tripId`, `runId`, `proposalId`, `planId`, `groupId`, `reportId`, `alertId` and `postId`. **One id finds every line of a run:** `runId` is on each line from the start of the proposal to the Save, over all the requests in between. A manual plan has no run; its `tripId` does the same.

A line never holds a name, an email, a password, a token, a key, an invite link, a prompt or text a person typed. `http.request` logs the route pattern (`/v2/invites/:token/accept`), never the URL. Text from an error is scrubbed of addresses, keys, bearer tokens and database URLs and cut at 300 characters.

| Event                             | When, and what it carries                                                                           |
| --------------------------------- | --------------------------------------------------------------------------------------------------- |
| `http.request`                    | every `/v2` request: `method`, `route`, `status`, `durationMs`                                      |
| `trip.created`                    | the request is opened: `dates`, `hours`, `startingPoint`, `amountVnd` for an individual trip        |
| `run.started`, `run.proposed`     | the agent starts; its proposal is stored: `seconds`, `toolCalls`, `repairRounds`, tokens, `warning` |
| `run.confirmed`, `run.planned`    | the author confirms; the draft is stored: the same totals, over both halves                         |
| `run.failed`, `run.unschedulable` | no draft came out: `phase`, `seconds`, `error`; or the pinned places that do not fit                |
| `tool.call`                       | each tool call: `seq`, `tool`, `startMs`, `durationMs`, `ok` (arguments and answer had their shape) |
| `model.call`                      | each model call: `model`, `durationMs`, `inputTokens`, `outputTokens`, `costMicroUsd`, `outcome`    |
| `plan.checked`, `repair.round`    | the agent checks its draft; a repair round starts: `round`, `violations` (codes)                    |
| `validator.run`                   | the backend's own validator, `where` it ran (`confirm` or `save`): `durationMs`, `violations`       |
| `plan.started`                    | a manual plan is opened                                                                             |
| `plan.edited`, `plan.conflict`    | an edit is stored: `changes` (stops added, removed or changed), `revision`; or refused as stale     |
| `save.refused`, `plan.saved`      | the Save is refused: `violations`; or done: `mode` (`agent` or `manual`), `revision`                |
| `stop.reported`                   | a stop is reported: `place`, `date`, `kind`                                                         |
| `alert.fired`, `alert.resolved`   | the alert changes state: `good`, `total`, `share`, `message`, `notified`                            |

`outcome` of a model call is `ok`, `timeout`, `error`, `not-json` or `wrong-shape`. `startMs` counts agent time from the start of the run and leaves out the wait for the author's choice. `costMicroUsd` is millionths of a US dollar, from the model's list price and the tokens of the reply.

## 2. Endpoints

All but the first need a signed-in `admin` or `observer`; any other role gets `403 not-allowed`. Everything here is read-only.

| Endpoint                         | Success                                                                                                                        |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `GET /version`                   | `200` `{ commit, startedAt }`, for anyone, outside `/v2`                                                                       |
| `GET /v2/me`                     | `200` `{ userId, role }` for any signed-in user; `role` is `member`, `business`, `admin` or `observer`                         |
| `GET /v2/obs/logs`               | `200` `{ lines }`: the newest `limit` (1 to 1000, default 200) that match `id`, `event` and `level`, oldest first              |
| `GET /v2/obs/runs`               | `200` `{ runs }`: the last 100 runs of 7 days, newest first, with `outcome`, `seconds`, `toolCalls`, `repairRounds`, `warning` |
| `GET /v2/obs/runs/{runId}/trace` | `200` `{ runId, tripId, planId, steps }`; each step has `kind`, `name`, `time`, `startMs`, `durationMs`, `ok` and `detail`     |
| `GET /v2/obs/metrics?hours`      | `200` the numbers of section 3 for the last `hours` (1 to 168, default 24)                                                     |
| `GET /v2/obs/sessions`           | `200` `{ sessions }`: section 4, the last 14 days, newest first                                                                |
| `GET /v2/obs/alerts`             | `200` `{ alerts }`, newest first                                                                                               |

An unknown query value is `400 validation`. A run with no lines has an empty `steps`.

## 3. Metrics

Plans per hour; p50 and p90 of `run.planned.seconds` (nearest rank); tool calls and how many were well formed; repair rounds; violations blocked by code (`plan.checked` and `save.refused`); runs stopped by a limit, by limit (a run counts once per limit); model calls, errors and timeouts; the cost of a plan; and the month's model spend (UTC month) against `MODEL_SPEND_CAP_USD` (default 5). The cap is shown, not enforced: the hard stop is the spend limit on the model account.

## 4. Planning sessions

One entry a trip, for comparing the two modes: `openedAt` is `trip.created`, `savedAt` is the first `plan.saved`, `seconds` is the time between them. `mode` is `manual` when the trip has a `plan.started`, else `agent`. `edits` adds up `plan.edited.changes` and `violationsBlocked` lists the codes of `plan.checked` and `save.refused`, both up to that first save.

## 5. The SLO and its alert

**90% of agent runs return a plan within 60 seconds of agent time, over 7 rolling days.** A run is good when it ends in `run.planned` with `seconds` of at most 60; `run.failed` and a slower plan are bad. A run the author never confirms counts for neither.

The alert looks at the last hour, so it fires while people are still affected: it fires once when the share of good runs in that hour drops below 90%, and resolves once when it is back at 90% or the hour has no runs left. It is checked after every run and every 5 minutes. Both changes are logged and posted to `ALERT_WEBHOOK_URL` as `{ "content": "..." }`, the body a Discord webhook takes; `notified` says whether that worked.

## 6. Changes

As `post-plans-save.md` section 9: additive only within `/v2`.
