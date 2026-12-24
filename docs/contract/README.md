# API version 2: the agreement between the three tracks

AI Travel Planner · 13 Dec 2026

PA#3 is built in three tracks at once: **A** (data, validator, search, web pages, deploy), **B** (tools, agent, model, CLI) and **C** (accounts, groups, the two confirmations, the wizard). This file fixes what the tracks share: paths, who may call them, the shapes they exchange, and the problem types. Each track writes the full contract of its own endpoints in this folder, one file per endpoint like `post-plans-save.md`, and its contract tests, before the code.

A detailed contract wins over this file. A change to a shared shape below is a change for all three tracks: make it in its own commit and tell the others.

## 1. Conventions

- Every endpoint lives under `/v2`. Requests and responses are JSON, UTF-8. Clients ignore response fields they do not know; the server ignores request fields it does not know.
- Ids of users, groups, trips, proposals, plans and runs are opaque strings (the server uses UUIDs). Clients never parse them.
- Places and menu items keep the ids of the shared data in `data/`: `"p001"`, `"p001-m1"`. `data/` is never edited.
- Money is an integer number of dong, in fields ending in `Vnd`. Only code computes money, never a model.
- `date` is `YYYY-MM-DD`; a time of day is `HH:MM` from `00:00` to `24:00`; both in Ho Chi Minh City time (UTC+7). The weekday of a date comes from the date itself. Timestamps are ISO 8601 in UTC.
- A signed-in caller sends `Authorization: Bearer <token>`, the token from sign-up or sign-in.
- Errors are RFC 9457 problem details, `Content-Type: application/problem+json`, with `type` = `https://ai-travel-planner.example/problems/<slug>` (section 6). Clients branch on `type` only.

## 2. Who sees what

The members of a trip are its author for an individual trip, or every member of its group for a group trip.

| Resource                  | Who can see it                                                                                    |
| ------------------------- | ------------------------------------------------------------------------------------------------- |
| Place, place search       | anyone, no token needed                                                                           |
| Profile                   | its user only                                                                                     |
| Group                     | its members                                                                                       |
| Trip                      | its author; the other members once one of its plans has been saved                                |
| Proposal                  | the author of the trip only, always                                                               |
| Run log                   | the author of the trip; `admin` and `observer` accounts                                           |
| Plan, current revision    | its author; every member of the trip while editing together is on (`manual-and-group-editing.md`) |
| Plan, last saved revision | every member of the trip, after the first save                                                    |

An account has one role: `member` (every sign-up), `business`, `admin` or `observer`. Roles are given on the server, never through the API.

A caller who cannot see a resource gets `404 not-found`, exactly as if it did not exist. Nothing reaches the group without the author's Save.

## 3. Shared shapes

### Stop

A plan is a list of stops, the same shape the class eval reads (`travel-eval/README.md`), so the CLI writes it as it is.

```json
{
  "date": "2026-12-16",
  "place": "p001",
  "start": "09:00",
  "end": "10:30",
  "items": [{ "item": "p001-m1", "qty": 1, "for": ["b2c4...", "e7f1..."] }]
}
```

| Field          | Rule                                                                                                    |
| -------------- | ------------------------------------------------------------------------------------------------------- |
| `place`        | a place id of the shared data                                                                           |
| `start`, `end` | `start` before `end`, both inside the trip's hours                                                      |
| `items[].item` | a menu item of that place. The entry ticket is a menu item of kind `ticket`, often `"Vào cửa"` at 0 VND |
| `items[].qty`  | integer, at least 1                                                                                     |
| `items[].for`  | the members who each take `qty` of the item: user ids, at least one, no repeats                         |

Every member takes at least one item at every stop, even a 0 VND entry, or the validator reports `no-item`. A place's `ticket_price_vnd` is never added on top of its items.

### Trip

```json
{
  "id": "1d3c...",
  "authorId": "b2c4...",
  "groupId": "9a8b...",
  "asOf": "2026-12-14",
  "dates": ["2026-12-16", "2026-12-17"],
  "hours": { "from": "08:00", "to": "21:00" },
  "startingPoint": "p014",
  "amountVnd": null
}
```

`groupId` is `null` for an individual trip, which then has `amountVnd`, the traveller's budget. A group trip reads the group's total and its members' caps at the moment of each check, not a copy. `asOf` is the date in Ho Chi Minh City when the trip was created; the forecast covers `asOf` to `asOf` + 6 days. `startingPoint` is a place id.

### Plan

```json
{
  "id": "5e6f...",
  "tripId": "1d3c...",
  "authorId": "b2c4...",
  "revision": 2,
  "status": "draft",
  "savedRevision": null,
  "savedAt": null,
  "stops": [],
  "violations": [],
  "warning": null,
  "runId": "7c8d..."
}
```

`stops` are in date and time order. `revision` goes up by 1 on every edit. `violations` is what the validator finds in this revision (section 4), shown to the author before Save. `warning` is set when the agent stopped at a limit (section 5). After a save the Plan also carries `spending`, as `post-plans-save.md` shows.

### Violation

`{ "code": "closed", "pointer": "/stops/1", "detail": "open 08:00-11:30, 13:00-17:00 on tue; the stop is 11:00-13:30" }`. `pointer` is a JSON Pointer into the Plan. The codes are in `post-plans-save.md` section 7; each matches a rule of `travel-eval/eval.mjs`.

## 4. Endpoints

| Endpoint                                                   | Track | Caller                                                | Success                    | Other statuses                                                               |
| ---------------------------------------------------------- | ----- | ----------------------------------------------------- | -------------------------- | ---------------------------------------------------------------------------- |
| `POST /v2/auth/sign-up`                                    | C     | anyone                                                | `201` `{ token, user }`    | `400 validation`, `409 email-taken`                                          |
| `POST /v2/auth/sign-in`                                    | C     | anyone                                                | `200` `{ token, user }`    | `400 validation`, `401 bad-credentials`                                      |
| `POST /v2/auth/sign-out`                                   | C     | signed in                                             | `204`                      | `401`                                                                        |
| `GET`, `PUT /v2/me/profile`                                | C     | signed in                                             | `200` profile, interests   | `400 validation`, `401`                                                      |
| `GET /v2/places?type&district&setting&day&time&priceLevel` | A     | anyone                                                | `200` `{ places }`         | `400 validation`                                                             |
| `GET /v2/places/{placeId}`                                 | A     | anyone                                                | `200` place with menu      | `404`                                                                        |
| `POST /v2/groups`, `GET /v2/groups`                        | C     | signed in                                             | `201` group, `200` list    | `400`, `401`                                                                 |
| `GET`, `PATCH /v2/groups/{groupId}`                        | C     | member; PATCH: its owner                              | `200` group                | `401`, `403 not-group-owner`, `404`                                          |
| `POST /v2/groups/{groupId}/invites`                        | C     | member                                                | `201` `{ url, expiresAt }` | `401`, `404`                                                                 |
| `POST /v2/invites/{token}/accept`                          | C     | signed in                                             | `200` group                | `401`, `404` (unknown or expired link)                                       |
| `PUT /v2/groups/{groupId}/members/{userId}/spending-cap`   | C     | that member only                                      | `200` group budget         | see `put-group-member-spending-cap.md`                                       |
| `POST /v2/trips`, `GET /v2/trips/{tripId}`                 | C     | signed in; GET: section 2                             | `201`, `200` trip          | `400`, `401`, `404`                                                          |
| `POST /v2/trips/{tripId}/proposals`                        | C, B  | trip author                                           | `201` proposal             | `401`, `404`, `429 rate-limited`, `503 agent-unavailable`                    |
| `POST /v2/proposals/{proposalId}/confirm`                  | C, B  | trip author                                           | `201` draft Plan           | `400`, `401`, `404`, `409 already-confirmed`, `422 pin-unschedulable`, `503` |
| `GET /v2/plans/{planId}`                                   | C     | section 2                                             | `200` Plan                 | `401`, `404`                                                                 |
| `PUT /v2/plans/{planId}`                                   | C     | plan author, or a member while editing together is on | `200` Plan, next revision  | `400`, `401`, `403 not-plan-author`, `404`, `409 revision-conflict`          |
| `POST /v2/plans/{planId}/save`                             | C, A  | plan author                                           | `200` saved Plan           | see `post-plans-save.md`                                                     |
| `GET /v2/groups/{groupId}/plans`                           | C     | member                                                | `200` saved plans only     | `401`, `404`                                                                 |
| `GET /v2/runs/{runId}`                                     | B, C  | trip author, admin, observer                          | `200` run log              | `401`, `404`                                                                 |

Added for PA#5, each in its own file:

| Endpoints                                                                                    | File                          |
| -------------------------------------------------------------------------------------------- | ----------------------------- |
| `GET /version`, `GET /v2/me`, `GET /v2/obs/...`                                              | `observability.md`            |
| `POST /v2/trips/{tripId}/manual-plan`, `PUT /v2/plans/{planId}/co-editing`                   | `manual-and-group-editing.md` |
| `POST /v2/plans/{planId}/reports`, `GET /v2/reports`                                         | `reports.md`                  |
| `/v2/me/places`, `/v2/me/want-to-go/...`, `/v2/places/{placeId}/check-ins`, `.../review(s)`  | `visits-and-reviews.md`       |
| `/v2/posts/...`, `/v2/admin/posts/...`                                                       | `posts.md`                    |
| `/v2/me/companion`, `/v2/companions/...`, `/v2/me/blocks/...`, `/v2/admin/companion-reports` | `companions.md`               |
| `GET /v2/holidays`: anyone, `200` `{ "holidays": [{ "date", "name" }] }`                     | here                          |

`day` in the place search is `mon` to `sun` and `time` is `HH:MM`; together they keep the places open at that moment, over every period of that day and the late hours of the day before.

## 5. The agent between C and B

Track C owns the HTTP side; track B owns `apps/api/src/agent` and hands C an `Agent` (`apps/api/src/shared/types.ts`). C's tests use a fake agent until B's is merged.

- **Proposal** (confirmation 1): 8 to 12 places, each `{ "place", "score" (0 to 10), "reason" (one sentence from the data), "slot" ("morning", "midday", "afternoon" or "evening") }`, plus `warning` and `runId`.
- **Confirm**: `{ "pinned": ["p001"], "removed": ["p007"] }`, both lists of places from the proposal, never overlapping. Every pinned place is in the draft; no removed place is. If a pinned place cannot be scheduled, `422 pin-unschedulable` names it and the proposal stays open.
- **Limits**: at most 12 tool calls, 2 repair rounds and 90 seconds of agent work per trip, counted across the proposal and the draft. At a limit the agent stops and returns its draft with the fewest violations, and `warning` is `{ "code": "tool-limit" | "repair-limit" | "time-limit", "detail" }`, shown in red. A draft with a warning still goes through the author's Save and the validator.
- **Public holidays**: `get_weather` adds `holiday`, the name, on a public holiday of Vietnam in 2027, and the agent asks for such a date even beyond the forecast. The names go to the model, and places whose checked note says their hours may change on a holiday are ranked last. The validator still checks the weekly hours: the data has no holiday hours.
- **Run log** (the author, `admin` and `observer`): the tool calls in order with their arguments as the model sent them, the repair rounds, the violations of each round, the prompts and the token usage. Prompts hold places and interests only, never a name or an email.

## 6. Problem types

The slugs of PA#2 stay with the same status and meaning: `invalid-json` 400, `validation` 400, `unauthenticated` 401, `not-plan-author` 403, `not-found` 404, `save-in-progress` 409, `revision-conflict` 409, `plan-invalid` 422, `internal` 500, `validator-unavailable` 503. New in version 2:

| Slug                | Status | Title                      | When                                                                |
| ------------------- | ------ | -------------------------- | ------------------------------------------------------------------- |
| `bad-credentials`   | 401    | Wrong email or password    | sign-in fails; never says which of the two was wrong                |
| `not-own-cap`       | 403    | Not your spending cap      | a member sets another member's cap                                  |
| `not-group-owner`   | 403    | Not the group's owner      | a member who did not create the group changes its name or total     |
| `email-taken`       | 409    | Email already registered   | sign-up with an email that has an account                           |
| `already-confirmed` | 409    | Proposal already confirmed | a second confirm of the same proposal                               |
| `pin-unschedulable` | 422    | Pinned place cannot fit    | a pinned place cannot be scheduled on any trip date; lists `places` |
| `rate-limited`      | 429    | Too many agent runs        | the caller started too many agent runs; carries `Retry-After`       |
| `not-allowed`       | 403    | Not allowed for this role  | the account's role cannot do this                                   |
| `check-in-required` | 403    | Check in first             | a review by someone who has not checked in at the place             |
| `not-opted-in`      | 403    | Not opted in               | the companion list, before opting in                                |
| `not-shared`        | 409    | Plan not shared yet        | editing together on a plan the group has not been given             |
| `agent-unavailable` | 503    | Planner unavailable        | the model API cannot be reached; carries `Retry-After`              |

`detail` never holds a stack trace, an SQL message, a file path, a token, a key, or a person's name or email.
