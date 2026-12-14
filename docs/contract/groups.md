# Groups and invite links: contract, version 1

AI Travel Planner · 14 Dec 2026

A group is a set of travellers who plan together. It has one owner, who sets its name and total. This file is the specification of the five group endpoints; the spending cap has its own file, `put-group-member-spending-cap.md`. Conventions, problem details and the shared problem types are those of `README.md`.

## 1. The Group

```json
{
  "id": "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d",
  "name": "Đà Lạt crew",
  "ownerId": "b2c4d6e8-0a1b-4c3d-9e5f-7a8b9c0d1e2f",
  "totalVnd": 4000000,
  "lowestCapVnd": null,
  "members": [
    { "userId": "b2c4d6e8-0a1b-4c3d-9e5f-7a8b9c0d1e2f", "displayName": "Đăng", "capVnd": null }
  ]
}
```

| Field              | Rule                                                                 |
| ------------------ | -------------------------------------------------------------------- |
| `name`             | 1 to 80 characters after trimming                                    |
| `totalVnd`         | integer, 0 to 1,000,000,000                                          |
| `lowestCapVnd`     | the lowest `capVnd` among the members, or `null` when nobody set one |
| `members`          | every member, in the order they joined; the owner is first           |
| `members[].capVnd` | the member's own cap, or `null`                                      |

A group never carries an email address. Only members see a group (`README.md` section 2).

## 2. Endpoints

All need `Authorization: Bearer <token>`; without a valid one the answer is `401 unauthenticated` with `WWW-Authenticate: Bearer`. A caller who is not a member of a group, or names a group that does not exist, gets `404 not-found` in both cases. Checks run in this order: token, group (`404`), role (`403`), body.

| Endpoint                            | Caller           | Success                    | Other statuses                       |
| ----------------------------------- | ---------------- | -------------------------- | ------------------------------------ |
| `POST /v2/groups`                   | anyone signed in | `201` Group                | `400 invalid-json`, `400 validation` |
| `GET /v2/groups`                    | anyone signed in | `200` `{ groups }`         | none                                 |
| `GET /v2/groups/{groupId}`          | a member         | `200` Group                | `404`                                |
| `PATCH /v2/groups/{groupId}`        | the owner        | `200` Group                | `403 not-group-owner`, `404`, `400`  |
| `POST /v2/groups/{groupId}/invites` | a member         | `201` `{ url, expiresAt }` | `404`                                |
| `POST /v2/invites/{token}/accept`   | anyone signed in | `200` Group                | `404`                                |

- `POST /v2/groups` takes `{ "name", "totalVnd" }`, both required. The caller becomes the owner and the first member, with no cap.
- `GET /v2/groups` lists the groups the caller belongs to, newest first.
- `PATCH` takes `{ "name"?, "totalVnd"? }` with at least one of them; an empty object, or one with only unknown fields, is a `validation` error with pointer `""`. A member who is not the owner gets `403 not-group-owner`.
- A body that is not valid JSON is `400 invalid-json`; a missing `Content-Type: application/json`, a body that is not an object, or a broken field is `400 validation` with the pointer of the field (`/name`, `/totalVnd`) and every broken field listed.

## 3. Invite links

`POST /v2/groups/{groupId}/invites` answers `201`:

```json
{
  "url": "https://ai-travel-planner.onrender.com/invites/Zq3...",
  "expiresAt": "2026-12-21T03:00:00.000Z"
}
```

- `url` is the public address of the site, then `/invites/` and the token. The token is 32 random bytes in base64url and the server keeps only its hash.
- The link is valid for 7 days from the moment it was made and may be used by any number of people until then. A link that is unknown or expired (`expiresAt` not after the current time) is `404 not-found`.
- `POST /v2/invites/{token}/accept` adds the caller to the group, last in join order with no cap, and answers `200` with the Group. A caller who is already a member gets `200` with the Group and nothing changes, also when two requests arrive at once.

## 4. Changes

As `post-plans-save.md` section 9: within `/v2` only additive changes; this file changes in its own commit that says why, before the code and tests that follow it.
