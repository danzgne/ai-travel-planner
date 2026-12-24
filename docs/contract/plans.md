# Reading and editing a plan, and the group's saved plans: contract, version 1

AI Travel Planner · 14 Dec 2026

A plan starts as a draft the author gets from confirmation 1 (`trips.md` section 5). The author reads it, edits its stops, and saves it (`post-plans-save.md`). Only then do the other members of the trip see it. This file is the specification of the three endpoints around Save. Conventions, the Stop, Trip and Plan shapes, `Authorization`, who can see a plan, and the problem types are those of `README.md` and `post-plans-save.md`; this file adds only what they leave open.

## 1. Endpoints

All need `Authorization: Bearer <token>`; without a valid one the answer is `401 unauthenticated` with `WWW-Authenticate: Bearer`. A caller who cannot see a resource, a resource that does not exist, and an id that is not a lower-case UUID all give the same `404 not-found`. Checks run in this order: token, visibility (`404`), who may call (`403`), body (`400`), then the rest.

| Endpoint                         | Caller                  | Success                   | Other statuses                                                      |
| -------------------------------- | ----------------------- | ------------------------- | ------------------------------------------------------------------- |
| `GET /v2/plans/{planId}`         | `post-plans-save.md` §2 | `200` Plan                | `401`, `404`                                                        |
| `PUT /v2/plans/{planId}`         | the plan's author       | `200` Plan, next revision | `400`, `401`, `403 not-plan-author`, `404`, `409 revision-conflict` |
| `GET /v2/groups/{groupId}/plans` | a member of the group   | `200` `{ plans }`         | `401`, `404`                                                        |

`POST /v2/plans/{planId}/save` is `post-plans-save.md`.

## 2. The Plan

The Plan of `README.md` section 3, with `spending` **always** present, as `post-plans-save.md` section 4 shows it. The editor shows spending against the limit while the author edits. `spending` is priced by code from the stops and read against the trip **as it is now** (the group's total and every member's cap at this moment). `violations` is what the validator finds for these stops against the same trip, now.

`status` is `"saved"` when `savedRevision` equals `revision`, and `"draft"` otherwise. Items carry `unitPriceVnd` only in a saved snapshot (the response of a Save); the Plan of a draft does not.

## 3. Reading a plan

`GET /v2/plans/{planId}`:

- **The author** gets the plan **as it is now**: the current revision, which may be newer than the last saved one, with `violations` and `spending` computed now. After a member lowers their cap, the author's Plan shows `over-member-limit`.
- **Another member of the trip, after a save**, gets the **last saved response**: the stored response of the latest successful Save, the same JSON as it was when saved. It does not move when the author edits again, when prices change, or when a member changes their cap.
- **Any member while editing together is on** (`manual-and-group-editing.md`) gets the current revision, as the author does.
- **Anyone else**, and any member before the first save: `404 not-found`, as if the plan did not exist.

## 4. Editing a plan

`PUT /v2/plans/{planId}` takes the whole list of stops:

```json
{
  "revision": 2,
  "stops": [
    {
      "date": "2026-12-16",
      "place": "p001",
      "start": "09:00",
      "end": "10:30",
      "items": [{ "item": "p001-m1", "qty": 1, "for": ["b2c4..."] }]
    }
  ]
}
```

| Field      | Rule                                                                                                     | Pointer on error                |
| ---------- | -------------------------------------------------------------------------------------------------------- | ------------------------------- |
| `revision` | integer, at least 1 and at most 2147483647: the revision the author edited                               | `/revision`                     |
| `stops`    | a list of at most 40 stops of `README.md` section 3                                                      | `/stops`                        |
| a stop     | `date` a real `YYYY-MM-DD`, `place` and `item` strings, `start` and `end` `HH:MM` (`end` may be `24:00`) | `/stops/0/date`, `/stops/0/end` |
| `qty`      | integer, at least 1                                                                                      | `/stops/0/items/0/qty`          |
| `for`      | a list of at least one user id (string), no repeats                                                      | `/stops/0/items/0/for`          |

- Only the **shape** is checked, in one `400 validation` listing every broken field. The server ignores fields it does not know, `unitPriceVnd` included: prices are never taken from the client.
- **Rule problems are not `400`.** An unknown place, a closed place, an over-limit spend and the rest of `post-plans-save.md` section 7 are stored as sent and come back in `violations`, so the author can fix them.
- The stops are stored sorted by `date`, then `start`. `revision` goes up by 1 and the answer is `200` with the Plan (section 2).
- The update is atomic on `revision`. A `revision` that is not the plan's current one is `409 revision-conflict` with `currentRevision`, and nothing changes.
- A member who can see the plan but is not its author gets `403 not-plan-author`, unless editing together is on; a caller who cannot see it gets `404`.
- Editing does not touch what was saved: the saved response, and what other members see, stay as the last Save left them.

## 5. The group's plans

`GET /v2/groups/{groupId}/plans`: a member of the group gets `200` `{ "plans": [...] }`. Each entry is the last saved response of a plan of one of the group's trips (section 3), and only plans that were saved at least once are listed, **newest save first** (`savedAt` descending). A group with none gives `{ "plans": [] }`. A caller who is not a member, or an id that is no group, gets `404`.

## 6. Save

Save is `post-plans-save.md`, unchanged by this file, with these notes on how it is stored:

- `revision` in a Save body is also at most 2147483647 (`400 validation` at `/revision` above it).
- One save at a time per plan: a second one while the first runs is `409 save-in-progress`. A lock older than 60 seconds is taken to have died and can be taken over.
- The save writes `savedRevision`, `savedAt`, the stored response and the release of the lock in one transaction. Every other outcome, `4xx` and `5xx` included, releases the lock and stores nothing.
- The stored response is a copy, never the live plan: editing the plan afterwards does not change a replay.
- The Dataset is read at the server's start. If the validator, the pricing or the data reads throw during a Save, the answer is `503 validator-unavailable` with `Retry-After: 30`, the plan stays as it was, and nothing is stored.
- If the plan is edited while its Save is running, the Save ends in `409 revision-conflict`.

## 7. Changes

As `post-plans-save.md` section 9: within `/v2` only additive changes; this file changes in its own commit that says why, before the code and tests that follow it.
