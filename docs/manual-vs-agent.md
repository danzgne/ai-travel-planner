# The agent against manual mode, on 10 requests

TODO: the verdict in one line.

## 1. Method

- **Who:** TODO: the person, on the deployment, commit TODO.
- **Requests:** our own, written on 24 December 2026 before any of them was planned. The dev set was not used: its dates are in the past, and the app refuses a trip before today.
- **Order:** odd requests start with the agent, even requests with manual mode, so neither mode always gets the benefit of a request already seen. The first mode meets the request for the first time; in the second one the person has seen it once.
- **Time:** from the log line `trip.created` (the request is opened) to the first `plan.saved` of the same trip. Both are written by the server; nobody used a stopwatch. The time to fill in the request form is outside both modes, since the form is the same.
- **Violations blocked:** the codes in `plan.checked` (the agent's own check of its draft) and `save.refused` (the backend validator at Save), up to that Save.
- **Edits:** stops added, removed or changed by the person before Save, from `plan.edited`.
- **Rule for both modes:** the person saves the first schedule they would really use, and does not race.

Anyone can repeat it: every trip made on the deployment appears under `/ops?tab=sessions` with its mode, time, violations and edits.

## 2. The ten requests

Group requests use one group of 4 with a total of 800,000 VND and caps of 300,000, 250,000, 200,000 and 250,000 VND.

| Id    | Dates                  | Hours          | Starting point                  | Budget                  | First mode | Why it is here                            |
| ----- | ---------------------- | -------------- | ------------------------------- | ----------------------- | ---------- | ----------------------------------------- |
| `r01` | 2026-12-25             | 08:00 to 13:00 | Bưu điện Trung tâm Sài Gòn      | one person, 400,000     | agent      | a short, easy morning                     |
| `r02` | 2026-12-26             | 13:00 to 20:00 | Bảo tàng Chứng tích Chiến tranh | one person, 500,000     | manual     | an afternoon into the evening             |
| `r03` | 2026-12-27             | 09:00 to 17:00 | Bảo tàng Lịch sử                | group, 800,000 and caps | agent      | a group with different caps               |
| `r04` | 2026-12-28             | 08:00 to 18:00 | Chùa Bà Thiên Hậu               | one person, 300,000     | manual     | a Monday, when several museums are closed |
| `r05` | 2026-12-29             | 17:00 to 22:30 | Chợ đêm Bến Thành               | group, 800,000 and caps | agent      | an evening, when most places are closed   |
| `r06` | 2026-12-29, 2026-12-30 | 09:00 to 17:00 | Hồ Con Rùa                      | one person, 900,000     | manual     | two days                                  |
| `r07` | 2026-12-30             | 07:00 to 12:00 | Bảo tàng Mỹ thuật               | group, 800,000 and caps | agent      | an early start for a group                |
| `r08` | 2027-01-01             | 09:00 to 18:00 | Bảo tàng Phụ nữ Nam Bộ          | one person, 600,000     | manual     | a public holiday, beyond the forecast     |
| `r09` | 2027-01-02, 2027-01-03 | 09:00 to 18:00 | Bảo tàng Tôn Đức Thắng          | group, 800,000 and caps | agent      | two days on one group total               |
| `r10` | 2026-12-31             | 08:00 to 20:00 | Khu du lịch Bình Quới 1         | one person, 100,000     | manual     | a very small budget, far from the centre  |

## 3. Result

TODO: one row a request: agent time, manual time, agent ÷ manual, violations blocked in each mode, edits to the agent's schedule. Then the median ratio and whether it is at most 0.5.

## 4. Where the agent lost

TODO: at least one request where it was slower or needed more edits, and why, from its trace.

## 5. Raw event lines

TODO: the lines `trip.created`, `run.started`, `run.planned`, `plan.started`, `plan.edited`, `plan.checked`, `save.refused` and `plan.saved` of each of the 20 trips, copied from `/ops?tab=logs`.
