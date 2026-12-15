# PA#3: the prototype with the LLM feature running

## Deployment

<https://ai-travel-planner-3655.onrender.com> (Render free instance, Neon Postgres). `GET /health` answers 200. A sleeping instance can take about a minute to answer the first request.

## Test accounts: four members of one group

Public on purpose. They use `example.com` addresses and hold no real data. The group is "PA3 test group", total 800 000 VND.

| Account                      | Email                  | Password           | Cap (VND) |
| ---------------------------- | ---------------------- | ------------------ | --------- |
| Test 1 (group owner, author) | pa3-test-1@example.com | `Sk-1VB0-NJ_VfWFZ` | 300 000   |
| Test 2                       | pa3-test-2@example.com | `o2rOP94qdtmROWZO` | 250 000   |
| Test 3                       | pa3-test-3@example.com | `R4HpxnbS1eFthNjD` | 200 000   |
| Test 4                       | pa3-test-4@example.com | `hp95DzGFKtOZU0nA` | 250 000   |

Anyone can use these accounts, so a cap, the total or the group name may have been changed. Each account may start 10 agent runs an hour; if Test 1 answers `429`, use Test 2 as the author.

## Data

The product owners' shared set, `data/`, at commit `50d277c` of `DuyITLOR/ai-travel-planner` (`dataset.json`: "AI Travel Planner shared data (product owners)"). `data/weather.json` is the dev set's frozen forecast. The deployed server checks rain against the live Open-Meteo forecast and falls back to that file; the agent command always reads the data folder.

## The agent command and the committed run

```bash
npm ci
npm run agent:run -- --data data --requests travel-eval/dev-set/requests.jsonl --out runs/dev
cd travel-eval && node eval.mjs --data ../data --requests dev-set/requests.jsonl \
  --plans ../runs/dev/plans.jsonl --tools ../runs/dev/tool-log.jsonl
```

The first command calls the real model and needs `ANTHROPIC_API_KEY`. The committed run is [`runs/dev`](runs/dev), made at commit `5a9c057` with `claude-haiku-5-5`. Its [`eval.txt`](runs/dev/eval.txt) says **PASS**: 12 of 12 plans with no violation, 0 plans over a cap or a total, 72 of 72 tool calls with the correct structure, 10.8 s at p90, 10.8 s for the slowest plan, at most 9 tool calls in a plan. One plan costs about $0.0013 (arithmetic in the README).

## Screen recording

[One group plan from the request to Save on the deployment](https://youtu.be/UZwUL0a7mUw), under 5 minutes.

## How the agent works

It is the fallback of section 5 of the brief. Code calls the tools in a fixed order; the model scores places and proposes the part of the day, and in a repair round chooses what to swap. The model never gets the place list: it gets at most 20 places that code cut from the `search_places` result, with aliases (`member_1`) and interest words. Code computes all money, and the validator checks every draft.

| Limit           | Where it is enforced           | Test with a fake model and a fake clock           |
| --------------- | ------------------------------ | ------------------------------------------------- |
| 12 tool calls   | `apps/api/src/agent/runner.ts` | `apps/api/test/agent/agent.test.ts`, "12 tool"    |
| 2 repair rounds | `apps/api/src/agent/agent.ts`  | `apps/api/test/agent/agent.test.ts`, "2 repair"   |
| 90 seconds      | `apps/api/src/agent/runner.ts` | `apps/api/test/agent/agent.test.ts`, "90 seconds" |

**Run log and prompts.** The trip's author reads `GET /v2/runs/{runId}`, or opens "Xem nhật ký chạy của trợ lý" on the proposal page (`/runs/{runId}`). It lists every tool call with its arguments, the violations of each round, the token counts and the exact prompts.

**A place with no hours, ticket price or menu** is never a candidate. All 150 places of the shared set have all three, so the deployment cannot show one being left out. The proof is in `apps/api/test/agent/tools.test.ts` and `apps/api/test/rules/validate.test.ts`.

## Checking by direct requests

Sign in as two members and keep the tokens:

```bash
BASE=https://ai-travel-planner-3655.onrender.com
PASS1=...   # Test 1, from the table above
PASS2=...   # Test 2
curl -s $BASE/v2/auth/sign-in -H 'content-type: application/json' \
  -d "{\"email\":\"pa3-test-1@example.com\",\"password\":\"$PASS1\"}"   # -> token A, user id A
curl -s $BASE/v2/auth/sign-in -H 'content-type: application/json' \
  -d "{\"email\":\"pa3-test-2@example.com\",\"password\":\"$PASS2\"}"   # -> token B
```

- **A draft is private before Save.** After A confirms a proposal and before pressing Save: `curl -i $BASE/v2/plans/PLAN_ID -H "authorization: Bearer TOKEN_B"` answers `404`, and `GET /v2/groups/GROUP_ID/plans` with token B does not list it.
- **Another member's cap.** `curl -i -X PUT $BASE/v2/groups/GROUP_ID/members/USER_ID_A/spending-cap -H "authorization: Bearer TOKEN_B" -H 'content-type: application/json' -d '{"capVnd":1}'` answers `403 not-own-cap`.
- **The validator at Save.** `PUT /v2/plans/PLAN_ID` with token A and a broken list of stops, then `POST /v2/plans/PLAN_ID/save` with `{"revision": n}`. Save answers `422 plan-invalid` and names each rule (`closed`, `over-member-limit`, `travel-time`, `unknown-place`, `unknown-item`, `rain`). The recorded results are in [`docs/pa3/deployment-checks.md`](docs/pa3/deployment-checks.md), and the same cases run as tests in `apps/api/test/contract/edited-save.test.ts`.
- **Save twice** with the same revision: the second answer carries `Idempotent-Replayed: true` and the group still has one schedule.

## Credits

OpenStreetMap, Wikimedia Commons and Open-Meteo are credited in the footer of every page; photo credits are on each place page.
