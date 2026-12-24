# Trips, proposals and run logs: contract, version 1

AI Travel Planner · 14 Dec 2026

A trip is what a traveller or a group wants to do: dates, hours, a starting point and a budget. The author asks the planning agent for a **proposal** (confirmation 1: 8 to 12 places the author keeps, pins or removes) and **confirms** it into a draft Plan. This file is the specification of the five trip endpoints and the run log. Conventions, the Trip, Plan and Violation shapes, the agent limits (`README.md` section 5) and the problem types are those of `README.md`; this file adds only what they leave open.

## 1. Endpoints

All need `Authorization: Bearer <token>`; without a valid one the answer is `401 unauthenticated` with `WWW-Authenticate: Bearer`. A caller who may not see a resource, a resource that does not exist, and an id that is not a lower-case UUID all give the same `404 not-found`. Checks run in this order: token, resource (`404`), body (`400`), then the rest.

| Endpoint                                  | Caller                             | Success        | Other statuses                                      |
| ----------------------------------------- | ---------------------------------- | -------------- | --------------------------------------------------- |
| `POST /v2/trips`                          | anyone signed in                   | `201` Trip     | `400 validation`, `400 invalid-json`, `404` (group) |
| `GET /v2/trips/{tripId}`                  | `README.md` section 2              | `200` Trip     | `404`                                               |
| `POST /v2/trips/{tripId}/proposals`       | the trip's author                  | `201` Proposal | `404`, `429 rate-limited`, `503 agent-unavailable`  |
| `GET /v2/proposals/{proposalId}`          | the trip's author                  | `200` Proposal | `404`                                               |
| `POST /v2/proposals/{proposalId}/confirm` | the trip's author                  | `201` Plan     | `400`, `404`, `409`, `422`, `429`, `503`            |
| `GET /v2/runs/{runId}`                    | the trip's author, admin, observer | `200` Run      | `404`                                               |

`GET /v2/proposals/{proposalId}` is added to `README.md` section 4 so that the wizard survives a reload. A proposal and a run are never visible to anyone but the author, whatever happens to the trip.

## 2. Creating a trip

`POST /v2/trips` takes:

```json
{
  "groupId": null,
  "dates": ["2026-12-16", "2026-12-17"],
  "hours": { "from": "08:00", "to": "21:00" },
  "startingPoint": "p014",
  "amountVnd": 1500000
}
```

| Field           | Rule                                                                                                                 | Pointer on error                             |
| --------------- | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| `groupId`       | required: a group id, or `null` for an individual trip                                                               | `/groupId`                                   |
| `dates`         | 1 to 7 real dates `YYYY-MM-DD`, no repeats, each on or after `asOf`; a bad or repeated date is reported at its index | `/dates`, `/dates/1`                         |
| `hours`         | `from` and `to` are `HH:MM` (`to` may be `24:00`), `from` before `to`                                                | `/hours/from`, `/hours/to`, `/hours` (order) |
| `startingPoint` | the id of a place of the shared data                                                                                 | `/startingPoint`                             |
| `amountVnd`     | individual trip: required, integer 0 to 1,000,000,000. Group trip: `null` or absent; a number is rejected            | `/amountVnd`                                 |

Every broken field is listed in one `400 validation`. `asOf` is today in Ho Chi Minh City, taken from the server's clock; the client does not send it. A `groupId` of a group the caller is not a member of, or that does not exist, is `404 not-found` (after the body checks).

The answer is `201` with the Trip of `README.md` section 3: `id`, `authorId` (the caller), `groupId`, `asOf`, `dates` as sent, `hours`, `startingPoint`, `amountVnd` (`null` for a group trip).

A group trip does not copy the group: each run reads the group's total and every member's cap at that moment (`README.md` section 3). The agent is told the members by user id, their caps and their interests; never a name or an email.

## 3. Reading a trip

`GET /v2/trips/{tripId}`: the author always; for a group trip, the other members of the group once one of the trip's plans has been saved (`README.md` section 2). Anyone else, `404`.

## 4. The proposal

`POST /v2/trips/{tripId}/proposals` takes no body, and answers `201`:

```json
{
  "id": "3f2e...",
  "tripId": "1d3c...",
  "status": "open",
  "places": [
    { "place": "p001", "score": 8.5, "reason": "A one-sentence reason.", "slot": "morning" }
  ],
  "warning": null,
  "runId": "7c8d...",
  "planId": null
}
```

- `places` and `warning` are the agent's (`README.md` section 5). The run log is **not** in the proposal: `runId` names it (section 6).
- `status` is `open`, `confirming` or `confirmed`. `planId` is `null` until the proposal is confirmed, then the id of the draft Plan.
- Each author may start **10 agent runs per rolling hour**, counting proposals and confirmations together. The 11th is `429 rate-limited` with `Retry-After` in whole seconds (at least 1).
- The server has no agent configured, or the agent throws: `503 agent-unavailable` with `Retry-After: 30`. Nothing is stored, and the proposal can simply be asked for again.
- A member who is not the author gets `404`, exactly like a stranger.

`GET /v2/proposals/{proposalId}` answers `200` with the same object, whatever its status. It works without an agent.

## 5. Confirmation 1

`POST /v2/proposals/{proposalId}/confirm` takes both lists, either of which may be empty:

```json
{ "pinned": ["p001"], "removed": ["p007"] }
```

- Every id must be a place of the proposal. An id that is not, is `400 validation` with the pointer of that entry (`/pinned/0`, `/removed/2`). A place repeated in a list is reported at the repeat; a place in both lists is reported at its entry in `removed`.
- The agent then builds the draft. The answer is `201` with the Plan of `README.md` section 3: `revision` 1, `status` `"draft"`, `savedRevision` and `savedAt` `null`, `stops` in date and time order, `warning` and `runId` of the run. `violations` are what `validatePlan` finds for these stops against the trip **as it is now** (its group's caps and total read at this moment), not what the agent believed. The Plan also carries `spending`, as `post-plans-save.md` shows it, priced by code from the stops.
- The 12 tool calls, 2 repair rounds and 90 seconds of `README.md` section 5 count across the proposal and the confirmation: the confirmation continues the proposal's run. `GET /v2/runs/{runId}` shows the whole of it.
- A confirmation counts against the same 10 runs per hour as a proposal (`429 rate-limited` with `Retry-After`).
- `422 pin-unschedulable` when a pinned place cannot be placed on any date: the body carries `places`, the ids that could not be. The proposal goes back to `open`, so the author may confirm again, for instance without that pin.
- No agent, or the agent throws: `503 agent-unavailable` with `Retry-After: 30`. The proposal goes back to `open`, and nothing else is stored.
- **Once.** Exactly one confirmation of a proposal succeeds. Any other confirmation of it, one that arrives later or one that arrives while another is still being built, is `409 already-confirmed`. A confirmation that ended in `422`, `429` or `503` does not use the proposal up. A confirmation that never finished (the server stopped in the middle of it) frees the proposal after 120 seconds: a confirm after that takes it over, and until then it is `409 already-confirmed`.

## 6. The run log

`GET /v2/runs/{runId}` answers `200` with the log of the run behind a proposal, as it stands after the latest step:

```json
{
  "id": "7c8d...",
  "tripId": "1d3c...",
  "toolCalls": [],
  "repairRounds": 0,
  "seconds": 12.3,
  "rounds": [],
  "prompts": [],
  "usage": { "inputTokens": 0, "outputTokens": 0 },
  "reports": []
}
```

`reports` holds the reports about stops of this run's plan (`reports.md`). The other fields after `tripId` are the run log of `README.md` section 5. Prompts hold places and interests only. The trip's author sees it, and so do `admin` and `observer` accounts, who answer for the reports; anyone else, `404`.

## 7. Changes

As `post-plans-save.md` section 9: within `/v2` only additive changes; this file changes in its own commit that says why, before the code and tests that follow it.
