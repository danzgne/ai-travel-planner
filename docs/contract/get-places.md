# `GET /v2/places` and `GET /v2/places/{placeId}`: contract, version 1

AI Travel Planner · frozen 13 Dec 2026

These two endpoints let anyone browse the shared place data (`data/`): search it, then read one place with its menu. Track B's `search_places` tool uses the same search code.

This file is the specification. The contract tests in `apps/api/test/contract/` check the code against it. If the code and this file disagree, the code is wrong. If this file is wrong, change it in its own commit that says why, never quietly.

## 1. Conventions

As in `README.md` section 1:

- Both endpoints live under `/v2`, need no token, and answer JSON, UTF-8.
- **Money is an integer number of dong**: every field ending in `Vnd`.
- Place ids and menu item ids are the ids of the shared data (`"p001"`, `"p001-m1"`).
- Times of day are `HH:MM` (24-hour) in Ho Chi Minh City time (UTC+7).
- Clients ignore response fields they do not know. The server ignores query parameters it does not know.

## 2. `GET /v2/places`

```http
GET /v2/places?type=museum&district=Qu%E1%BA%ADn%201&day=tue&time=10:30 HTTP/1.1
```

| Parameter    | Rule                                                                                                                             |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| `type`       | a place `category` such as `museum` or `park_nature`, matched exactly. A value no place has is not an error: the result is empty |
| `district`   | the district exactly as the data writes it, e.g. `Quận 1`. No case folding, no accent stripping                                  |
| `setting`    | `indoor` or `outdoor`                                                                                                            |
| `day`        | `mon`, `tue`, `wed`, `thu`, `fri`, `sat` or `sun`                                                                                |
| `time`       | `HH:MM`, `00:00` to `23:59`. Needs `day`                                                                                         |
| `priceLevel` | integer 1 to 4, matched exactly                                                                                                  |

Every parameter is optional and may appear once. The filters are combined with AND; with none, every place is returned.

`day` with `time` keeps the places open at that minute of that weekday. Opening is half-open: a place is open at its opening minute and closed at its closing minute, and closed in a midday break. Late hours past midnight count for the next weekday, so a place open until `26:00` on a Friday is open at `01:00` on Saturday. A place with no opening hours is never open. `day` alone, without `time`, filters nothing.

### Response

`200 OK`, `Content-Type: application/json`, the places sorted by `id`:

```json
{
  "places": [
    {
      "id": "p001",
      "name": "Bảo tàng Chứng tích Chiến tranh",
      "nameEn": "War Remnants Museum",
      "category": "museum",
      "district": "Quận 3",
      "setting": "indoor",
      "priceLevel": 1,
      "ticketPriceVnd": 40000,
      "lat": 10.7794,
      "lon": 106.692,
      "image": {
        "file": "p001.jpg",
        "author": "Someone",
        "license": "CC BY-SA 4.0",
        "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0/",
        "page": "https://commons.wikimedia.org/wiki/File:p001.jpg"
      },
      "candidate": true
    }
  ]
}
```

| Field            | Rule                                                                                                                                                                                                                                |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `nameEn`         | `null` when the place has no English name                                                                                                                                                                                           |
| `ticketPriceVnd` | `null` when the price is unknown                                                                                                                                                                                                    |
| `image`          | the place's first image with its credit, or `null` when it has none                                                                                                                                                                 |
| `candidate`      | `true` when the place has opening hours, a ticket price and at least one menu item. Only candidates may be planned (`post-plans-save.md` section 7, `not-candidate`). Places that are not candidates are still listed, with `false` |

## 3. `GET /v2/places/{placeId}`

`200 OK`: every field of the summary except `image`, plus:

| Field                    | Rule                                                                                                                                                                                                                                                                                                                             |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `categoryVi`             | the Vietnamese name of the category                                                                                                                                                                                                                                                                                              |
| `address`, `description` | strings                                                                                                                                                                                                                                                                                                                          |
| `typicalDurationMin`     | integer minutes                                                                                                                                                                                                                                                                                                                  |
| `interests`              | list of strings                                                                                                                                                                                                                                                                                                                  |
| `hours`                  | `null` when unknown, otherwise `{ "mon": [["08:00", "17:00"]], ... }` for all seven weekdays: each day is a list of `[opens, closes]` periods in order, `[]` when closed all day. Late hours past midnight are already split: a period to `26:00` on a Friday is `["18:00", "24:00"]` on `fri` and `["00:00", "02:00"]` on `sat` |
| `hoursNote`              | string or `null`                                                                                                                                                                                                                                                                                                                 |
| `images`                 | list of `{ "file", "author", "license", "licenseUrl", "page" }`, the credits of each image; `licenseUrl` may be `null`                                                                                                                                                                                                           |
| `menu`                   | list of `{ "id", "name", "kind", "priceVnd" }`, in the order of the data; `[]` when the place has none                                                                                                                                                                                                                           |
| `candidate`              | as in section 2                                                                                                                                                                                                                                                                                                                  |

An id that names no place is `404 not-found`.

## 4. Errors

Problem details as in `post-plans-save.md` section 8.

| Case                                                                                                                                    | Result                                                                                                                                                   |
| --------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A parameter breaks section 2: a bad `setting`, `day`, `time` or `priceLevel`, `time` without `day`, or a parameter given more than once | `400 validation`, with one `errors[]` entry `{ "pointer", "detail" }` for each broken parameter. The pointer is `/query/<parameter>`, e.g. `/query/time` |
| `placeId` names no place                                                                                                                | `404 not-found`                                                                                                                                          |

`time` without `day` is reported at `/query/day`.

## 5. Changes

- Within `/v2`, only additive changes: a new optional parameter, a new response field.
- Anything else is `/v3`: renaming or removing a field, or changing the meaning of a parameter or of `candidate`.
- This file changes in its own commit, with the reason in the message, before the code and tests that follow it.
