# Posts, promotions and approval: contract, version 1

AI Travel Planner · 24 Dec 2026

| Endpoint                                 | Caller    | Success               | Other statuses                         |
| ---------------------------------------- | --------- | --------------------- | -------------------------------------- |
| `GET /v2/posts`                          | signed in | `200` `{ posts }`     | `401`                                  |
| `POST /v2/posts`                         | signed in | `201` post            | `400`, `401`, `403 not-allowed`        |
| `PUT`, `DELETE /v2/posts/{postId}/like`  | signed in | `200` post            | `401`, `404`                           |
| `GET /v2/posts/{postId}/comments`        | signed in | `200` `{ comments }`  | `401`, `404`                           |
| `POST /v2/posts/{postId}/comments`       | signed in | `201` comment         | `400`, `401`, `404`                    |
| `GET /v2/admin/posts`                    | admin     | `200` pending `posts` | `401`, `403 not-allowed`               |
| `POST /v2/admin/posts/{postId}/decision` | admin     | `200` post            | `400`, `401`, `403 not-allowed`, `404` |

- The body of a post is `{ "kind", "text": 1 to 1000 characters, "placeId": a place id or null }`. A `moment` is public at once. A `promotional` post needs a `business` account and is `pending` until an admin sends `{ "approved": true }`; `false` rejects it. A post is decided once: a second decision is `404`.
- `GET /v2/posts` lists the 100 newest approved posts and the caller's own whatever their `status`. A post that is not approved is `404` for likes and comments.
- A post is `{ "id", "authorName", "kind", "text", "placeId", "status", "createdAt", "likes", "liked", "comments", "mine" }`. A like counts once per person. A comment is 1 to 500 characters.
- **No post reaches the agent.** Posts are not in the shared data, no tool reads them, and a promotion cannot change which places are proposed. The page marks a promotion as one.
