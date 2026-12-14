# Sign-up, sign-in, sign-out and profile: contract, version 1

AI Travel Planner · frozen 14 Dec 2026

An account is an email, a password and a display name. Sign-up and sign-in return a bearer token; every signed-in endpoint of version 2 takes it. A profile holds the display name and the interests the planner uses for the user.

This file is the specification; its contract tests check the code against it. Conventions, problem details and the shared problem types are those of `README.md`.

## 1. Endpoints

| Endpoint                 | Caller    | Success                 | Other statuses                                              |
| ------------------------ | --------- | ----------------------- | ----------------------------------------------------------- |
| `POST /v2/auth/sign-up`  | anyone    | `201` `{ token, user }` | `400 invalid-json`, `400 validation`, `409 email-taken`     |
| `POST /v2/auth/sign-in`  | anyone    | `200` `{ token, user }` | `400 invalid-json`, `400 validation`, `401 bad-credentials` |
| `POST /v2/auth/sign-out` | signed in | `204`, no body          | `401 unauthenticated`                                       |
| `GET /v2/me/profile`     | signed in | `200` profile           | `401 unauthenticated`                                       |
| `PUT /v2/me/profile`     | signed in | `200` profile           | `400 invalid-json`, `400 validation`, `401 unauthenticated` |

Every signed-in endpoint without a valid token answers `401 unauthenticated` with `WWW-Authenticate: Bearer`. A token is invalid when it is missing, unknown, signed out or past its expiry.

A request body must be a JSON object sent with `Content-Type: application/json`. Malformed JSON is `invalid-json`. Valid JSON that is not an object, or a request without that content type, is a `validation` error with pointer `""`. All field errors of one request are listed together in `errors`, each with a JSON Pointer into the request body.

## 2. Sign-up

```http
POST /v2/auth/sign-up
Content-Type: application/json

{ "email": "Dang@Example.com ", "password": "correct horse", "displayName": "Đăng" }
```

| Field         | Rule                                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------------ |
| `email`       | required. Trimmed and lowercased, then it matches `^[^@\s]+@[^@\s]+\.[^@\s]+$`, at most 254 characters |
| `password`    | required. 8 to 128 characters, kept as sent (not trimmed)                                              |
| `displayName` | required. Trimmed, 1 to 50 characters                                                                  |

`201 Created`:

```json
{
  "token": "x7Qe...",
  "user": {
    "id": "b2c4d6e8-0a1b-4c3d-9e5f-7a8b9c0d1e2f",
    "email": "dang@example.com",
    "displayName": "Đăng"
  }
}
```

The email is the trimmed, lowercased one. No response ever carries the password or its hash. The same email in any other case or with spaces around it is `409 email-taken`.

## 3. Sign-in

`{ "email", "password" }`, both required strings; the email is trimmed and lowercased as in sign-up. `200 OK` with the same `{ token, user }` as sign-up (a new session each time).

An unknown email and a wrong password both give `401 bad-credentials` with the same `detail`, and take the same work, so the response does not tell which was wrong.

## 4. Sign-out

`POST /v2/auth/sign-out` with the bearer token, no body. `204`. The session of that token is deleted: the token gives `401` from then on. Other sessions of the user stay.

## 5. Tokens

A token is 32 random bytes, base64url. The server keeps only its SHA-256, never the token. A session lasts 30 days from sign-up or sign-in; after that the token is invalid.

## 6. Profile

```json
{
  "userId": "b2c4d6e8-0a1b-4c3d-9e5f-7a8b9c0d1e2f",
  "email": "dang@example.com",
  "displayName": "Đăng",
  "interests": ["history", "food"]
}
```

`PUT /v2/me/profile` takes `{ "displayName", "interests" }`, both required, and replaces both. `200` with the profile as above.

| Field         | Rule                                                                                                                                                                                                                                |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `displayName` | trimmed, 1 to 50 characters                                                                                                                                                                                                         |
| `interests`   | a list of at most 10 distinct words, each one of the interests the places of the shared data carry. `[]` is allowed. An unknown word is a `validation` error with pointer `/interests/<index>`; too many words, one at `/interests` |

A new account has `interests: []`.
