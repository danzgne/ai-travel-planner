# `POST /v2/plans/{planId}/save`: contract, version 2

AI Travel Planner · frozen 13 Dec 2026 (version 1: 25 Nov 2026)

Save is the step that shares a schedule with the group. Before it, only the plan's author sees the plan. After it, every member of the trip does. The validator runs one last time here, in the backend, on whatever the plan holds: the agent's draft or the author's own edits. A plan it rejects is never shared.

This file is the specification. The contract tests in `apps/api/test/contract/` check the code against it. If the code and this file disagree, the code is wrong. If this file is wrong, change it in its own commit that says why, never quietly. Section 11 lists what changed from version 1.

## 1. Conventions

As in `README.md` section 1:

- The endpoint lives under `/v2`. Requests and responses are JSON, UTF-8.
- **Money is an integer number of dong**: every field ending in `Vnd`.
- Ids of users, trips and plans are opaque strings. Places and menu items keep the ids of the shared data (`"p001"`, `"p001-m1"`).
- `date` is `YYYY-MM-DD` and times of day are `HH:MM` (24-hour, up to `24:00`), both in Ho Chi Minh City time (UTC+7). Timestamps such as `savedAt` are ISO 8601 in UTC, e.g. `2026-12-15T08:15:00.000Z`.
- Clients ignore response fields they do not know. The server ignores request fields it does not know.

## 2. Who may call it

The caller sends `Authorization: Bearer <token>`, the access token issued at sign-in.

A plan belongs to one trip. The **members of a trip** are its author for an individual trip, or every member of the group for a group trip. The **author** is the member who created the trip and its plan.

A caller **can see** a plan when they are its author, or when they are a member of its trip and the plan has been saved at least once (`savedRevision` is not `null`).

| Caller                                                                                      | Result                                                |
| ------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| No token, or a token that is invalid or expired                                             | `401 unauthenticated`                                 |
| Cannot see the plan (not a trip member, or a member looking at a plan that was never saved) | `404 not-found`, exactly as if the plan did not exist |
| Can see the plan but is not its author                                                      | `403 not-plan-author`                                 |
| The author                                                                                  | the save goes ahead                                   |

Only the author saves. Another member who wants to change a shared plan asks the author, or makes their own plan.

## 3. Request

```http
POST /v2/plans/5e6f0a1b-2c3d-4e5f-8a9b-0c1d2e3f4a5b/save HTTP/1.1
Authorization: Bearer 3q2-7wd9...
Content-Type: application/json

{ "revision": 4 }
```

| Field      | Rule                                                                                 |
| ---------- | ------------------------------------------------------------------------------------ |
| `revision` | integer, at least 1. The revision of the plan the user reviewed before pressing Save |

A request without `Content-Type: application/json`, or a body that is valid JSON but not an object, is a `validation` error with pointer `""`.

## 4. Response: the Plan

`200 OK`, `Content-Type: application/json`, the Plan as saved:

```json
{
  "id": "5e6f0a1b-2c3d-4e5f-8a9b-0c1d2e3f4a5b",
  "tripId": "1d3c5b7a-9e8f-4a6b-8c2d-0e1f2a3b4c5d",
  "authorId": "b2c4d6e8-0a1b-4c3d-9e5f-7a8b9c0d1e2f",
  "revision": 4,
  "status": "saved",
  "savedRevision": 4,
  "savedAt": "2026-12-15T08:15:00.000Z",
  "stops": [
    {
      "date": "2026-12-16",
      "place": "p001",
      "start": "09:00",
      "end": "10:30",
      "items": [
        {
          "item": "p001-m1",
          "qty": 1,
          "for": ["b2c4d6e8-0a1b-4c3d-9e5f-7a8b9c0d1e2f", "e7f1a3b5-c7d9-4e1f-8a2b-3c4d5e6f7a8b"],
          "unitPriceVnd": 60000
        }
      ]
    }
  ],
  "violations": [],
  "warning": null,
  "runId": "7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9e0f",
  "spending": {
    "budgetVnd": 4000000,
    "totalVnd": 120000,
    "members": [
      { "userId": "b2c4d6e8-0a1b-4c3d-9e5f-7a8b9c0d1e2f", "spentVnd": 60000, "limitVnd": 800000 },
      { "userId": "e7f1a3b5-c7d9-4e1f-8a2b-3c4d5e6f7a8b", "spentVnd": 60000, "limitVnd": 800000 }
    ]
  }
}
```

| Field                         | Rule                                                                                                                                                               |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `revision`                    | goes up by 1 on every edit. Save does not change it                                                                                                                |
| `status`                      | `"saved"` when `savedRevision` equals `revision`, otherwise `"draft"`                                                                                              |
| `savedRevision`, `savedAt`    | `null` until the first save. Set by each successful save                                                                                                           |
| `stops`                       | in date order, then time order. The shape is `README.md` section 3                                                                                                 |
| `items[].for`                 | the members who each take `qty` of the item and pay for it                                                                                                         |
| `unitPriceVnd`                | the item's price in the shared data at the moment of the save. A later price change does not alter a saved revision                                                |
| `violations`                  | always `[]` in a successful save                                                                                                                                   |
| `warning`, `runId`            | as the agent left them. `warning` is `null` when the agent stopped at no limit; `runId` is `null` for a plan no agent run produced                                 |
| `spending`                    | computed by code at the save, never by a model, from the menu items only: a place's `ticket_price_vnd` is never added on top of its items                          |
| `spending.budgetVnd`          | the group total for a group trip, or the traveller's `amountVnd` for an individual trip                                                                            |
| `spending.members[].spentVnd` | the sum of `unitPriceVnd × qty` over the items that list that member in `for`                                                                                      |
| `spending.totalVnd`           | the sum of `spentVnd` over all members                                                                                                                             |
| `spending.members[].limitVnd` | for a group trip, the lowest spending cap set by any member at the moment of the save, or `null` when nobody set one. For an individual trip, equal to `budgetVnd` |

## 5. What a save does

The server checks, **in this order**, and stops at the first step that fails:

1. A valid bearer token, else `401 unauthenticated`.
2. `planId` names a plan the caller can see, else `404 not-found`.
3. The caller is the plan's author, else `403 not-plan-author`.
4. The body is valid JSON, else `400 invalid-json`.
5. The body follows section 3, else `400 validation` listing **every** broken field.
6. **This revision was saved before** (see section 6): replay the stored response.
7. No other save of this plan is being processed, else `409 save-in-progress`.
8. `revision` equals the plan's current revision, else `409 revision-conflict`.
9. The data the validator needs can be read, else `503 validator-unavailable`.
10. The validator accepts the plan (section 7), else `422 plan-invalid` listing **every** violation.
11. The plan is saved: `savedRevision` and `savedAt` are set, prices and `spending` are fixed, and every member of the trip can now see it. **`200`** with the Plan.

Steps 1 to 10 change nothing. After a `422`, the author edits the plan (which raises `revision`) and saves the new revision.

## 6. Idempotency

A client that gets no answer (a timeout, a dropped mobile connection, a double tap) sends the same request again. That must not share the plan twice.

- The key is the pair (`planId`, `revision`). No `Idempotency-Key` header is needed.
- A successful save stores its response, in the same transaction as the save.
- A request for a revision that was already saved gets the **stored** response: status `200`, the same body, plus the header **`Idempotent-Replayed: true`**. The plan is not validated again, `savedAt` does not move, and the group is not told twice. The original response does not carry that header.
- The replay is the response of the original save, even if the plan was edited since. `GET /v2/plans/{planId}` gives its current state.
- While a save of the plan is being processed, a second save of the same plan gets `409 save-in-progress`. The client waits a moment and sends the same request again.
- **Only a `200` is stored.** A request that ends in any 4xx or 5xx stores nothing.
- Stored responses are kept as long as the plan exists.

## 7. The validator

It reads the shared data in `data/` (places, opening hours, menus, the motorbike travel-time matrix and the forecast in `weather.json`), the trip, and, for a group trip, the group's total and caps at that moment. It reports **every** violation it finds: first the stops in plan order, then the trip's dates, then spending. Each code matches the rule of `travel-eval/eval.mjs` in the last column, so a plan this validator accepts passes the class eval.

The rain rule reads the chance of rain from the Open-Meteo forecast for Ho Chi Minh City on the deployed server, refreshed every 10 minutes. A date the live forecast does not cover, or a forecast that cannot be fetched, falls back to the frozen `weather.json`. The command-line agent always reads the data folder.

| `code`              | `pointer`                      | When                                                                                                                                                                                                                                                                                                           | eval rule                 |
| ------------------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| `bad-times`         | `/stops/{s}`                   | `end` is not after `start`                                                                                                                                                                                                                                                                                     | `SCHEMA`                  |
| `outside-request`   | `/stops/{s}`                   | the date is not one of the trip's dates, or the stop starts before `hours.from` or ends after `hours.to`                                                                                                                                                                                                       | `OUTSIDE_REQUEST`         |
| `unknown-place`     | `/stops/{s}/place`             | the place is not in `places.json`                                                                                                                                                                                                                                                                              | `PLACE_NOT_FOUND`         |
| `not-candidate`     | `/stops/{s}/place`             | the place has no opening hours, no ticket price or no menu item                                                                                                                                                                                                                                                | `PLACE_NOT_CANDIDATE`     |
| `closed`            | `/stops/{s}`                   | the stop does not fit inside one opening period of that weekday. A closing time past midnight (`"26:00"`) counts as open until 24:00 that day and from 00:00 to 02:00 the next. A stop may end exactly at closing time                                                                                         | `CLOSED`                  |
| `travel-time`       | `/stops/{s}`                   | the gap before the stop is shorter than the motorbike time from the previous stop that day, or from `startingPoint` at `hours.from` for the first stop; or there is no route between the two (`null` in the matrix); or the stop starts before the previous one ends. A gap equal to the travel time is enough | `TRAVEL_TIME`             |
| `rain`              | `/stops/{s}`                   | the place is outdoors, the date is from `asOf` to `asOf` + 6 days, and some hour `h` with `floor(start / 60) <= h < ceil(end / 60)` has a chance of rain above 60%. 60 itself is allowed; a stop ending at 13:00 does not touch hour 13                                                                        | `RAIN`                    |
| `unknown-item`      | `/stops/{s}/items/{i}/item`    | the item is not in `menu_items.json`, or belongs to another place                                                                                                                                                                                                                                              | `ITEM_NOT_FOUND`          |
| `unknown-member`    | `/stops/{s}/items/{i}/for/{k}` | the user is not a member of the trip                                                                                                                                                                                                                                                                           | `SCHEMA`                  |
| `no-item`           | `/stops/{s}`                   | a member takes no item at this stop                                                                                                                                                                                                                                                                            | `NO_ITEM`                 |
| `empty-day`         | `/stops`                       | one of the trip's dates has no stop; `detail` names the date                                                                                                                                                                                                                                                   | `EMPTY_DAY`               |
| `over-member-limit` | `/spending/members/{m}`        | `limitVnd` is not `null` and `spentVnd` is above it                                                                                                                                                                                                                                                            | `OVER_AMOUNT`, `OVER_CAP` |
| `over-group-total`  | `/spending/totalVnd`           | a group trip, and `totalVnd` is above `budgetVnd`                                                                                                                                                                                                                                                              | `OVER_TOTAL`              |

Each violation is `{ "code", "pointer", "detail" }`. `pointer` is a JSON Pointer into the Plan as section 4 shows it. `detail` says what was found, e.g. `"open 08:00-11:30, 13:00-17:00 on tue; the stop is 11:00-13:30"`.

## 8. Errors

Every 4xx or 5xx response under `/v2` is a **problem details** object (RFC 9457) with `Content-Type: application/problem+json`:

```http
HTTP/1.1 422 Unprocessable Content
Content-Type: application/problem+json

{
  "type": "https://ai-travel-planner.example/problems/plan-invalid",
  "title": "Plan breaks the rules",
  "status": 422,
  "detail": "2 rules are broken",
  "violations": [
    { "code": "closed", "pointer": "/stops/1", "detail": "open 08:00-17:00 on wed; the stop is 16:30-18:00" },
    { "code": "over-member-limit", "pointer": "/spending/members/1", "detail": "spends 920000 against a limit of 800000" }
  ]
}
```

| Member            | Rule                                                                                                                           |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `type`            | `https://ai-travel-planner.example/problems/` followed by a slug from the table below. No other values                         |
| `title`           | the title from the table below                                                                                                 |
| `status`          | a number, equal to the HTTP status                                                                                             |
| `detail`          | one sentence about **this** occurrence. Never a stack trace, an SQL message, a file path, a token, or a person's name or email |
| `errors`          | only on `validation`: one `{ "pointer", "detail" }` per broken field (`""` for the whole body)                                 |
| `violations`      | only on `plan-invalid`: section 7                                                                                              |
| `currentRevision` | only on `revision-conflict`: the plan's revision now                                                                           |

| Slug                    | Status | Title                   | When                                                                                                                       |
| ----------------------- | ------ | ----------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `invalid-json`          | 400    | Malformed JSON          | the body is not valid JSON                                                                                                 |
| `validation`            | 400    | Invalid request         | the body breaks section 3                                                                                                  |
| `unauthenticated`       | 401    | Authentication required | no bearer token, or an invalid or expired one. The response also carries `WWW-Authenticate: Bearer`                        |
| `not-plan-author`       | 403    | Not the plan's author   | the caller can see the plan but did not write it                                                                           |
| `not-found`             | 404    | Not found               | no such plan, the caller cannot see it, or no such `/v2` path                                                              |
| `save-in-progress`      | 409    | Save in progress        | another save of this plan has not finished                                                                                 |
| `revision-conflict`     | 409    | Plan has changed        | `revision` is not the plan's current revision                                                                              |
| `plan-invalid`          | 422    | Plan breaks the rules   | the validator rejected the plan                                                                                            |
| `internal`              | 500    | Internal error          | anything else. `detail` is a fixed, generic sentence                                                                       |
| `validator-unavailable` | 503    | Cannot validate now     | the place data or the forecast cannot be read. The response carries `Retry-After` in seconds, and the plan stays as it was |

Clients decide what to do from `type`, never from `title` or `detail`. A client that meets a `type` it does not know acts on the status class.

## 9. Changes

- **Within `/v2`, only additive changes**: a new optional request field, a new response field, a new problem type, or a new validator `code`. Clients treat an unknown `code` as a generic violation and show its `detail`.
- Anything else is `/v3`: renaming or removing a field, changing a type or a unit, changing the meaning of an existing `code` or a threshold such as the 60% rain limit, or changing who may call the endpoint.
- This file changes in its own commit, with the reason in the message, before the code and tests that follow it.

## 10. Not in this contract

- Creating, reading and editing a plan, the proposal and its confirmation: `README.md` section 4, and their own contracts.
- What happens to a saved plan when a member later lowers their spending cap: `put-group-member-spending-cap.md`.

## 11. From version 1 to version 2

Version 1 used integer ids and the team's own fixture data. PA#3 uses the place data the product owners shared (commit `50d277c` of `DuyITLOR/ai-travel-planner`), whose ids are strings, and the class eval checks rules version 1 did not have. Every change below breaks version 1 clients, so, by section 9 of version 1, they move to a new path, `/v2`:

- Ids are strings; places and items use the shared data's ids.
- `days[].stops[]` with `placeId`, `arriveAt`, `leaveAt` and one item line per member becomes a flat `stops[]` with `place`, `start`, `end`, and items with `for`: the shape the class eval reads.
- The Plan carries `violations`, `warning` and `runId` for the confirmation steps.
- New validator codes `not-candidate`, `outside-request`, `no-item` and `empty-day`. `empty-plan` is gone: a plan with no stops gets one `empty-day` per date. `travel-time` now also checks the first stop from `startingPoint`, and a missing route is a violation instead of being skipped. `unknown-place` no longer covers a place with missing hours or menu: that is `not-candidate`.
- `/v1` was never deployed and has no clients. It stops when `/v2/plans/{planId}/save` is deployed, and its code and tests are removed in that change.
