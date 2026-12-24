# Travel companions: contract, version 1

AI Travel Planner · 24 Dec 2026

| Endpoint                               | Caller    | Success                             | Other statuses            |
| -------------------------------------- | --------- | ----------------------------------- | ------------------------- |
| `GET`, `PUT /v2/me/companion`          | signed in | `200` `{ optedIn, about, blocked }` | `400`, `401`              |
| `GET /v2/companions`                   | opted in  | `200` `{ companions }`, best first  | `401`, `403 not-opted-in` |
| `PUT`, `DELETE /v2/me/blocks/{userId}` | signed in | `204`                               | `401`, `404`              |
| `POST /v2/companions/{userId}/reports` | signed in | `201` `{ "reported": true }`        | `400`, `401`, `404`       |
| `GET /v2/admin/companion-reports`      | admin     | `200` `{ reports }`                 | `401`, `403 not-allowed`  |

- Nobody is listed without opting in: `PUT /v2/me/companion` takes `{ "optedIn", "about": at most 300 characters }`. Only people who opted in see the list, and opting out removes the person and deletes `about`.
- A companion is `{ "userId", "displayName", "about", "interests", "score", "reason", "source" }`. `score` is 0 to 100. `source` is `ai` when the model scored it and `overlap` when the server used the share of common interests instead, because the model failed or the caller asked more than 20 times in an hour.
- **The model gets interests only**, under aliases (`candidate_1`): never a name, an id, an email or `about`. An answer is kept in memory and used again for the same two sets of interests.
- A block works in both directions: neither person sees the other. A person can block or report only someone the list shows them; any other id is `404`. A report (`{ "reason": 1 to 500 characters }`) goes to the admins, who see the reported person's display name and the reason.
