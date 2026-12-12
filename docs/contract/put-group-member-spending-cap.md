# `PUT /v2/groups/{groupId}/members/{userId}/spending-cap`: contract, version 1

AI Travel Planner · frozen 13 Dec 2026

A group has one total, set by its owner, and each member may set a spending cap for themself. The lowest cap in the group is the limit every member's spending is checked against (validator code `over-member-limit` in `post-plans-save.md`). Only the member a cap belongs to can set or remove it: nobody else, not even the group's owner, can change it.

This file is the specification; its contract tests check the code against it. Conventions, problem details and the shared problem types are those of `README.md`.

## 1. Who may call it

The caller sends `Authorization: Bearer <token>`.

| Caller                                              | Result                                                 |
| --------------------------------------------------- | ------------------------------------------------------ |
| No token, or a token that is invalid or expired     | `401 unauthenticated`, with `WWW-Authenticate: Bearer` |
| Not a member of the group, or no such group         | `404 not-found`, exactly as if the group did not exist |
| A member, and `userId` is not a member of the group | `404 not-found`                                        |
| A member, and `userId` is another member            | `403 not-own-cap`                                      |
| A member, and `userId` is the caller                | the change goes ahead                                  |

## 2. Request

```http
PUT /v2/groups/9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d/members/b2c4d6e8-0a1b-4c3d-9e5f-7a8b9c0d1e2f/spending-cap HTTP/1.1
Authorization: Bearer 3q2-7wd9...
Content-Type: application/json

{ "capVnd": 600000 }
```

| Field    | Rule                                                                                   |
| -------- | -------------------------------------------------------------------------------------- |
| `capVnd` | required. A whole number of dong, from 0 to 1,000,000,000, or `null` to remove the cap |

A request without `Content-Type: application/json`, or a body that is valid JSON but not an object, is a `validation` error with pointer `""`. A broken `capVnd` is a `validation` error with pointer `/capVnd`.

## 3. Response

`200 OK` with the group's budget as it is now:

```json
{
  "groupId": "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d",
  "totalVnd": 4000000,
  "lowestCapVnd": 600000,
  "members": [
    { "userId": "b2c4d6e8-0a1b-4c3d-9e5f-7a8b9c0d1e2f", "displayName": "Đăng", "capVnd": 600000 },
    { "userId": "e7f1a3b5-c7d9-4e1f-8a2b-3c4d5e6f7a8b", "displayName": "Thắng", "capVnd": null }
  ]
}
```

| Field              | Rule                                                                 |
| ------------------ | -------------------------------------------------------------------- |
| `totalVnd`         | the group total                                                      |
| `lowestCapVnd`     | the lowest `capVnd` among the members, or `null` when nobody set one |
| `members`          | every member, in the order they joined                               |
| `members[].capVnd` | the member's own cap, or `null`                                      |

The same request sent twice gives the same result: `PUT` sets the value, it does not add to it.

## 4. What a change does

The server checks, in this order, and stops at the first step that fails: the token (`401`), the group (`404`), `userId` (`404` or `403 not-own-cap`), the body (`400 invalid-json`, then `400 validation`). Then it stores the cap and answers `200`. Steps that fail change nothing.

A new cap applies from the next check on:

- **Saved revisions are not changed.** The group keeps seeing the plan it was shown.
- The next `GET` or `PUT` of a draft reports `over-member-limit` in its `violations` if a member now spends above the new lowest cap, and the next save is refused with `422 plan-invalid` until the plan fits.

## 5. Errors

| Slug              | Status | When                                                  |
| ----------------- | ------ | ----------------------------------------------------- |
| `invalid-json`    | 400    | the body is not valid JSON                            |
| `validation`      | 400    | the body breaks section 2; `errors` lists every field |
| `unauthenticated` | 401    | no valid bearer token                                 |
| `not-own-cap`     | 403    | the caller is a member and `userId` is another member |
| `not-found`       | 404    | section 1                                             |
| `internal`        | 500    | anything else, with a fixed, generic `detail`         |

`detail` never names a person or shows an email.

## 6. Changes

As `post-plans-save.md` section 9: within `/v2` only additive changes; this file changes in its own commit that says why, before the code and tests that follow it.
