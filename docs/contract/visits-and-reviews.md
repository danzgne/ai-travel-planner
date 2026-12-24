# Want to go, check-ins and reviews: contract, version 1

AI Travel Planner · 24 Dec 2026

| Endpoint                              | Caller    | Success                              | Other statuses                               |
| ------------------------------------- | --------- | ------------------------------------ | -------------------------------------------- |
| `GET /v2/me/places`                   | signed in | `200` `{ wantToGo, visits }`         | `401`                                        |
| `PUT /v2/me/want-to-go/{placeId}`     | signed in | `204`, also when it is already there | `401`, `404`                                 |
| `DELETE /v2/me/want-to-go/{placeId}`  | signed in | `204`, also when it is not there     | `401`                                        |
| `POST /v2/places/{placeId}/check-ins` | signed in | `201` `{ placeId, at }`              | `401`, `404`                                 |
| `GET /v2/places/{placeId}/reviews`    | anyone    | `200` `{ count, average, reviews }`  | `404`                                        |
| `PUT /v2/places/{placeId}/review`     | signed in | `200` the review                     | `400`, `401`, `403 check-in-required`, `404` |

- `wantToGo` lists place ids, newest first. `visits` has one entry a place, `{ "placeId", "count", "lastAt" }`, latest first; the map of visits is drawn from it. Both are private.
- A review is `{ "stars": 1 to 5, "text": at most 1000 characters }`, one per person and place; a second `PUT` replaces it. **Only someone who has checked in at that place can review it.** A check-in is the person's word: the server does not check where they are.
- `average` has one decimal, `null` with no reviews. A review shows its author's display name and `userId`.
- `get_profile` gives the agent the places a member has been to, and the agent ranks them after new ones. Reviews are never given to the agent or its model.
