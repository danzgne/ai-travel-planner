# Manual plans and editing together: contract, version 1

AI Travel Planner · 24 Dec 2026

A traveller can plan without the agent, on the same data and under the same validator, and a group can work on one plan. Both reuse the Plan and the endpoints of `plans.md`; this file adds two endpoints and says what changes for a member.

## 1. Endpoints

| Endpoint                              | Caller            | Success          | Other statuses                                               |
| ------------------------------------- | ----------------- | ---------------- | ------------------------------------------------------------ |
| `POST /v2/trips/{tripId}/manual-plan` | the trip's author | `201` draft Plan | `401`, `404`                                                 |
| `PUT /v2/plans/{planId}/co-editing`   | the plan's author | `200` Plan       | `400`, `401`, `403 not-plan-author`, `404`, `409 not-shared` |

## 2. A manual plan

`POST .../manual-plan` takes no body and answers an empty draft: `revision` 1, no `stops`, `runId` `null`, and the `empty-day` violations the validator already finds. No model is called. From there it is a plan like any other: `PUT` stores the stops and returns the violations, and `POST .../save` refuses a plan the validator does not pass, with the same `422 plan-invalid`.

## 3. Editing together

`PUT .../co-editing` takes `{ "enabled": true }` or `false`. The plan must belong to a group trip and have been saved once, or the answer is `409 not-shared`: nothing reaches the group before the author's Save.

While it is on, the Plan carries `"coEditing": true` and `editedBy`, the id of the last person who edited it (`null` before the first edit). Every member of the trip then sees the **current** revision with `GET /v2/plans/{planId}` and may `PUT` stops. Save stays with the author: a member still gets `403 not-plan-author`. When it is off, both fields are absent and `plans.md` section 3 applies again.

**No edit is lost silently.** `PUT` names the revision it was made on. Of two edits made on the same revision one is stored and the other is `409 revision-conflict` with `currentRevision`, and stores nothing. The page then keeps the refused edit, shows how the two versions differ, and lets the person pick; it never picks for them.

## 4. Changes

As `post-plans-save.md` section 9. The two new fields appear only while editing together is on, so the Plan of a client that does not know them stays as it was.
