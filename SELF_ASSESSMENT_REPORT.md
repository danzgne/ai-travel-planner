# Self-assessment: PA#3

Submitted by:

- 23127166, Nguyễn Hoàng Đăng
- 23127260, Tô Minh Thắng
- 23127351, Lê Minh Đức

Total we claim: 92 / 100

| Criterion                                | Max | We claim | Evidence                                                                                                                                                                                                                                                                                                                                                              |
| ---------------------------------------- | --- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Search and groups, on your deployment | 20  | 19       | Deployment and accounts in `PA3.md`. Search and detail: `apps/api/src/places/`, `apps/web/src/pages/Search.tsx`, `PlaceDetail.tsx`. Invite, total, own cap only (`403 not-own-cap`): `apps/api/src/groups/`, tests `apps/api/test/contract/groups.test.ts`, `spending-cap.test.ts`. Credits in the footer. Checked on the deployment: `docs/pa3/deployment-checks.md` |
| 2. The agent, through the seven tools    | 25  | 22       | `apps/api/src/agent/` (`tools/`, `runner.ts`, `agent.ts`), limit tests `apps/api/test/agent/agent.test.ts`, run log `GET /v2/runs/{id}` and `/runs/{id}`, model and cost in README and `AI-LOG.md`. Commit `9291c1d` fixes the 90-second limit when the model call itself times out (test `3024b4f`)                                                                  |
| 3. The two confirmations                 | 15  | 14       | `apps/api/src/proposals/`, `apps/api/src/plans-v2/`; tests `apps/api/test/contract/proposals.test.ts`, `plans.test.ts`, `plans-save.test.ts`, `edited-save.test.ts`. 8 to 12 places: test `6269dec`, fix `2725e45`                                                                                                                                                    |
| 4. The validator in the backend          | 20  | 19       | `apps/api/src/rules/`, tests `apps/api/test/rules/` (test `a740f2c` before code `d4e3d83`). Save on an edited schedule, one case per rule: `e56c3b6`. Live forecast for the rain rule: contract `9449126`, test `431b5d4`, code `ee9bd91`. Directed saves on the deployment: `docs/pa3/deployment-checks.md`                                                          |
| 5. The agent command and a first eval    | 10  | 10       | README "Run the agent on the dev set"; `runs/dev` with `eval.txt`: PASS, 12/12 plans, 72/72 tool calls. `data/` and `travel-eval/` are as published. Re-scored with `eval.mjs`, the result matches `eval.txt`                                                                                                                                                         |
| 6. Tests first, one part per commit      | 5   | 3        | Rule and limit tests land before the code. In part B many commits were made within the same minute, so a marker may read them as split afterwards. The fixes of 15 December are test-then-code pairs                                                                                                                                                                  |
| 7. AI-LOG.md                             | 5   | 5        | `AI-LOG.md`: tool and part for every task, with Changed and Rejected lines, for example the agent booking adults on child tickets and how it was found                                                                                                                                                                                                                |

## What we did not manage

- Part B's history has several commits in the same minute, which weakens the evidence that each part was done in its own step. We did not rewrite history to hide it.
- The agent's limits are counted per proposal, not per trip: asking for a new proposal starts a new run.
- A malformed model reply during a repair round ends in `503 agent-unavailable` and the draft of that step is lost.
- The shared data has no place without hours, price or menu, so that rule is shown by tests only.
- The agent calls five of the seven tools. `get_menu` and `get_travel_time` exist and are tested, but the scheduler reads menus and travel times from the dataset in code.
- `get_weather` reads only the chance of rain. It ignores the `holiday` field of `weather.json`.
- The agent picks the cheapest adult ticket by name. It does not know weekday and weekend prices, so it can book a weekday ticket on a weekend.
- On one of our Windows machines `npm test` sometimes ends with a crashed Vitest worker (exit code `0xC0000409`, no failed assertion). In a Linux container with the network cut it passed 4 times out of 4.
