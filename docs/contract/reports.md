# Reporting a stop: contract, version 1

AI Travel Planner · 24 Dec 2026

Anyone who can see a plan can report a stop that was wrong. A report is kept in a list and linked to the log of the run that chose the stop, so the team can see why it was chosen.

| Endpoint                          | Caller                       | Success             | Other statuses       |
| --------------------------------- | ---------------------------- | ------------------- | -------------------- |
| `POST /v2/plans/{planId}/reports` | anyone who can see the plan  | `201` report        | `400`, `401`, `404`  |
| `GET /v2/reports`                 | signed in                    | `200` `{ reports }` | `401`                |
| `GET /v2/runs/{runId}`            | trip author, admin, observer | `200`, + `reports`  | `trips.md` section 6 |

The body is `{ "date", "place", "kind", "note" }`. `kind` is `closed`, `wrong-price`, `too-far` or `not-a-fit`; `note` is optional, at most 500 characters. `date` and `place` must name a stop the caller can see in the plan, or the answer is `400 validation` at `/place`.

A report is `{ "id", "planId", "runId", "placeId", "date", "kind", "note", "createdAt", "mine" }`. `runId` is `null` for a manual plan. The list is newest first: the reports the caller sent and those about plans the caller wrote; an `admin` or an `observer` sees all. It never says who sent a report. The log line `stop.reported` carries the ids, the place and the kind, never the note.
