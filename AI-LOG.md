# AI-LOG

One entry per task where an assistant did part of the work, written as we go.

## The model inside the product

- Anthropic `claude-haiku-5-5`, called only from the backend. The key has a $5 per month spend limit (README, "Model and secrets").
- What leaves our system: places, menu items, travel times, weather and members' interests. Never names or email addresses.
- Cost of one plan in production, read from the dashboard (`/ops`) on 2026-12-24: **$0.0010**, 12 plans for $0.0122. Over our ten requests it went from $0.0004 to $0.0015.
- Cost of one plan on the dev set (measured 2026-12-15, `runs/dev/usage.json`): 23,436 input and 25,848 output tokens for 12 plans. 23,436 × $0.10/1M = $0.00234; 25,848 × $0.50/1M = $0.01292; total $0.01527, about $0.0013 a plan.

## 2026-11-25: plan PA#2 from the rubric and the brief

Tool: Claude Code.
Asked for: read the PA#2 rubric, the AI Travel Planner brief and the IA#3 contract, and turn them into an ordered plan.
Kept: the order. Protect `main` first, then send every change through a PR, so the red check and the deliberate contract break happen in real history.
Changed: nothing. We followed its phases in order.
Rejected: reusing our PA#1 repository. It proposed a different project, so we started a clean one.
By hand: none of the plan text. We gave it the IA#3 `CONTRACT.md` and the session 3 slides (4 to 6) it was missing, and picked `POST /plans/{planId}/save` from the endpoints it shortlisted.

## 2026-11-25: repository scaffold, checks and CI

Tool: Claude Code.
Asked for: an npm workspaces repo with one command each for lint, format check, type check and tests, and a CI that runs the same commands.
Kept: Express 5 in `apps/api`, Vitest + supertest, ESLint + Prettier + `tsc`, one CI job per check plus a gitleaks scan of each push and pull request. Also the TypeScript 6.0 pin: the latest TypeScript is 7, which typescript-eslint 8 does not support.
Changed: nothing.
Rejected: a Next.js full-stack app. We want a separate API so model keys stay in the backend.
By hand: none of the code. We chose the stack from the three it offered and where the repo lives (`danzgne/ai-travel-planner`).

## 2026-11-25: branch protection on main

Tool: Claude Code, through the GitHub API.
Asked for: protect `main`: PR required, the five CI checks required, branch up to date, no bypass for admins, no force push or deletion.
Kept: all of it, including zero required approvals so one member can merge. We checked it against the settings page by hand (screenshots in PA2.md).
Changed: nothing.
Rejected: nothing.
By hand: the screenshots.

## 2026-11-25: rules file, permissions and secrets

Tool: Claude Code.
Asked for: a first draft of `AGENTS.md`, the permission tiers in `.claude/settings.json`, `.env.example` and the README section on the model key.
Kept: all of it as drafted: `AGENTS.md`, `CLAUDE.md` as a one-line `@AGENTS.md` import, the allow / ask / deny lists in `.claude/settings.json`, `.env.example` and the README section.
Changed: nothing.
Rejected: our own idea of making `CLAUDE.md` a symlink to `AGENTS.md`. Git on Windows checks a symlink out as a one-line text file, so we kept the import.
By hand: the choices it asked us for (Anthropic Haiku, a $5 cap, Claude Code and Codex as our tools), and setting the $5 spend limit in the Claude Console.

## 2026-11-25: contract for POST /v1/plans/{planId}/save

Tool: Claude Code.
Asked for: the contract of one endpoint in `docs/contract/`, with the sections of the IA#3 `CONTRACT.md` plus who may call it.
Kept: all of it as drafted: author-only save (404 for anyone who cannot see the plan, 403 for a member who can), idempotency keyed on (`planId`, `revision`) with `Idempotent-Replayed`, the ten validator codes and the ten problem types.
Changed: nothing.
Rejected: `PUT /groups/{groupId}/members/{userId}/spending-cap`, the smaller endpoint it offered as a fallback.
By hand: choosing the endpoint, and reviewing and merging PR #2.

## 2026-11-26: write the plan-save contract tests

Tool: Codex.
Asked for: prepare the injectable app and write the contract tests first for PA2 step 1.
Kept: Supertest assertions for all problem types, access rules, check order, replay, concurrency, and plan validation.
Changed: ESLint caught unsafe assignments from Vitest's untyped asymmetric matchers. Codex gave the matcher values type `unknown` before the test commit and kept the assertions.
Rejected: using a later request with a different key to prove a failed save was not cached. The test now retries the same plan and revision after the plan reaches that revision.
Evidence: [red CI run](https://github.com/danzgne/ai-travel-planner/actions/runs/45680538157) and [blocked merge](docs/pa2/plans-save-blocked.webp).

## 2026-11-26: implement the plan-save endpoint

Tool: Codex.
Asked for: implement the save contract for PA2 step 2, then record the workflow.
Kept: route-local body parsing, integer pricing, plan validation, and saved-response replay.
Changed: ESLint caught the first raw-body adapter rejecting with an arbitrary callback value. Codex kept existing errors and converted other failures to an Error before the implementation commit.
Rejected: keeping the replay snapshot aliased to the current in-memory plan. The store copies the successful response when it records the save.
Evidence: [implementation commit](https://github.com/danzgne/ai-travel-planner/commit/5ffcaf0adc7c437a36f1060f7fd3f017a3a94e40) and [workflow record](docs/pa2/plans-save-workflow.md).

## 2026-11-26: deliberate contract break to verify CI gate

Tool: Antigravity (Gemini).
Asked for: break one contract rule in code only on branch `demo/contract-break`, open a PR so CI catches it on `test`, comment with the failing test, and close without merging (PA2 step 3).
Kept: deleting only the 5-line `store.getSaved(id, revision)` replay lookup in `apps/api/src/plans/save.ts` so `lint`, `format`, `typecheck`, and `secrets` stay green while `POST /v1/plans/{planId}/save > replays the original successful body before and after an edit` fails.
Changed: on Windows (`core.autocrlf=true`), `npm run format:check` flagged all 24 checked-out files for CRLF line endings; instead of reformatting unrelated files, we checked `save.ts` directly with Prettier (`--end-of-line auto`) and kept the commit scoped to the 5-line deletion so Linux CI `format` passed.
Rejected: running `npm run format` across the workspace or deleting the `demo/contract-break` branch after closing the PR, so the red commit and PR remain easy for graders to inspect.
By hand: reviewed the diff and local failure output, and approved the commit, push, and PR creation.
Evidence: [PR #5 (closed)](https://github.com/danzgne/ai-travel-planner/pull/5), [commit 61d9221](https://github.com/danzgne/ai-travel-planner/commit/61d92217170e306da2187acda00a295fc441bf37), and [red CI run](https://github.com/danzgne/ai-travel-planner/actions/runs/45750788014).

## 2026-11-26: update AGENTS.md with rules from real incidents

Tool: Antigravity (Gemini).
Asked for: turn real incidents from earlier AI-LOG entries into concise rules in `AGENTS.md` for PA2 step 4, update `AI-LOG.md`, and merge through a PR.
Kept: three incident-backed rules under `Conventions`—cloning stored replay snapshots and normalizing non-`Error` middleware rejections (`2026-11-26: implement the plan-save endpoint`), typing Vitest asymmetric matchers as `unknown` and retrying the same `(planId, revision)` key (`2026-11-26: write the plan-save contract tests`), and keeping `CLAUDE.md` as an `@AGENTS.md` import on Windows (`2026-11-25: rules file, permissions and secrets`).
Changed: combined the replay-cloning and middleware-error lessons from the same implementation entry into one line to keep `AGENTS.md` short.
Rejected: adding a Windows `core.autocrlf` formatting note to `AGENTS.md`; kept it in `AI-LOG.md` only since it is a local Git setting rather than a codebase rule.
By hand: selected which real incidents to promote, approved editing `AGENTS.md`, and authorized committing and merging the PR under `ThangTo`.

## 2026-11-26: rewrite the incident rules in AGENTS.md by hand

Tool: none for the text. Claude Code only committed it and opened the PR.
Asked for: nothing. An assistant had drafted the three rules added in PR #6, so we rewrote them ourselves.
Kept: the two real incidents (a stored replay that pointed at the live plan, and a test that proved "not cached" with a different key) and the note on keeping `CLAUDE.md` as an import.
Changed: moved the two incident rules under Never, cut each to one sentence, and dropped the ESLint details (non-`Error` rejections, untyped Vitest matchers).
Rejected: nothing.
By hand: the whole `AGENTS.md` change in commit "docs: rewrite the incident rules in AGENTS.md by hand".

## 2026-11-26: PA2.md and the self-assessment

Tool: Claude Code.
Asked for: check steps 1 to 4 against the rubric, then draft `PA2.md` with the evidence links and a first draft of `SELF_ASSESSMENT_REPORT.md`.
Kept: its review of steps 1 to 4, which found that the `AGENTS.md` incident rules were still assistant-written (fixed by hand in PR #7), and `PA2.md` as drafted after it checked that every file and GitHub link resolves.
Changed: nothing in `PA2.md`.
Rejected: nothing.
By hand: the team list, and the final marks in `SELF_ASSESSMENT_REPORT.md`.

## 2026-11-26: correct the gitleaks claim and fix Windows line endings

Tool: Claude Code.
Asked for: correct the README and AI-LOG lines about the secret scan, and make a fresh clone on Windows pass `format:check`.
Kept: the corrected wording. `gitleaks-action` scans only the new commits of each push or pull request, not the whole history as the README, this log and our first self-assessment draft said.
Changed: nothing.
Rejected: nothing.
By hand: deciding to fix both before tagging.

## 2026-12-11: import the shared place data and the class eval

Tool: Claude Code.
Asked for: read the PA#3 rubric, the class brief and the eval README, then copy the product owners' `data/` and the lecturer's `travel-eval/` into the repository byte for byte.
Kept: `data/` from `DuyITLOR/ai-travel-planner` at commit `50d277c`, the version the dev-set README names, checked against the product owners' git blob ids; `travel-eval/` from the Classroom zip of 10 December (`eval.mjs` sha256 `ce6c207a54e54de4a8e6ffbb4e42831be59bbe3edaa0e8c85a29fb5031bff559`); the dev set's `weather.json` copied into `data/`, as its README asks. `.gitattributes` marks both folders `-text`, so git never changes their line endings, and Prettier and ESLint skip them. `node travel-eval/eval.mjs --data data --check-data` passes: 150 of 150 places can be candidates.
Changed: the assistant's first byte-for-byte check reported every data file as different. Its shell loop used a variable named `path`, which zsh ties to `PATH`, so `git` was no longer found and every comparison failed. With another name, all 21 files match.
Rejected: `atp-data-export.zip`, an earlier export of the same data. Its hours, prices, menu items and travel times match `50d277c`, but its `places.json` has no `checked_at`, `images`, `notes` or `verification`, so it is not the published file, and `eval.mjs` requires `checked_at`.
By hand: downloading the eval zip from Classroom.

## 2026-12-13: prepare the three tracks of PA#3

Tool: Claude Code.
Asked for: the shared groundwork that lets three people build PA#3 at once: the data module, version 2 of the API contract, the types the tracks code against, and a skeleton of the web app.
Kept: `apps/api/src/data/`, which reads `places.json`, `menu_items.json`, `travel_time_matrix.json` and `weather.json`, splits a closing time past 24:00 into the next day and joins periods that touch, as `eval.mjs` does. Its tests came first, one slice at a time, each slice run red before its code, except a few checks of bad places and menu items, which were written with the hours code. A one-off script compared its opening hours with the hours `eval.mjs` builds, for all 150 places and 7 days: no difference. `docs/contract/README.md` (every `/v2` endpoint, who may call it, the shared shapes and problem types), version 2 of `post-plans-save.md` and the new `put-group-member-spending-cap.md`. `apps/api/src/shared/types.ts`. `apps/web` with React 19 and Vite 8, built into `apps/web/dist` and served by the API, with tests for the routes it must leave to the API.
Changed: the assistant first read the four data files with `Promise.all`, so its "names the missing file" test depended on which failed read settled first; the files are now read one after another. Its first `npm install --workspace` for the web app printed "no workspace folder present" and installed nothing into `apps/web`; this was caught by reading `apps/web/package.json`, and the install was run again. A test fixture used `document`, which ESLint rejects in the API's test folder. Asking for vite `^8.4.2` also raised the vite that vitest runs on from 8.3.8 to 8.4.2, an upgrade nobody had approved; the web app now asks for `^8.3.8`, so the lockfile only adds packages.
Rejected: keeping the `/v1` path with string ids, since section 9 of the version 1 contract puts any type change on a new path; version 2 is `/v2`. Stub functions that throw "not implemented": the tracks get types to implement and use fakes in their tests instead, so no stub can ship by mistake. Adding zod only to check data files that are never edited.
By hand: nothing.

## 2026-12-13: add the shared dependencies

Tool: Claude Code.
Asked for: one small pull request with the packages more than one track needs, merged before the tracks start, so they do not conflict in `package-lock.json`.
Kept: `zod` 4.6.7, `pg` 8.23.1 with `@types/pg`, and `@anthropic-ai/sdk` 1.20.0 in `apps/api`; `react-router` 8.5.4 in `apps/web`. Compared with `main`, the lockfile only adds 27 packages and changes the version of none.
Changed: nothing.
Rejected: nothing.
By hand: nothing.

## 2026-12-13: the version 2 validator and pricing (part A, step 1)

Tool: Claude Code (Claude Opus 5.5 wrote the plan and reviewed the diff; a Claude Sonnet 5.5 subagent wrote the tests and the code).
Asked for: `apps/api/src/rules/` with `priceStops` and `validatePlan`, typed as `PriceStops` and `ValidatePlan` in `shared/types.ts`, one test per code of section 7 of `post-plans-save.md`, tests committed before the code, then a check against `eval.mjs`.
Kept: pricing from menu items only (`ticket_price_vnd` never added, as `eval.mjs` reads the shared data) and the lowest cap in the group as every member's limit (eval's default `lowest` reading); the 13 rules with exact `{ code, pointer }` assertions, including a stop in a midday break, a stop ending at closing time, a place open until `26:00`, a gap equal to the travel time, 60% rain and a stop ending at 13:00. Five plans over `data/` for dev-set requests (one valid, one closed stop, one short gap, one invented item, one member over the lowest cap) were scored with both `eval.mjs` and `validatePlan`: the same rules in every case.
Changed: the first `no-item` code reported one violation per member; the test expects one per stop, so the code was fixed, not the test. Two test expectations were corrected in the test commits before any code existed.
Rejected: reusing the version 1 validator in `apps/api/src/plans/`; it reads the old plan shape and lacks `outside-request`, `not-candidate`, `no-item`, `empty-day` and the travel time from the starting point. Track C removes it with `/v1`.
By hand: nothing yet. Open from review: a stop at an unknown place is not checked for unknown members (the plan is refused anyway for `unknown-place`).

## 2026-12-13: place search, `GET /v2/places` (part A, step 2)

Tool: Claude Code (Claude Opus 5.5 planned and reviewed; a Claude Sonnet 5.5 subagent wrote the contract, the tests and the code).
Asked for: `docs/contract/get-places.md` first, then tests, then `apps/api/src/places/`: search by type, district, setting, weekday and time, and price level, and a detail page with hours, images and the menu.
Kept: the contract, tests run red before the code (13 failing), `searchPlaces` with an optional `candidatesOnly` for track B's `search_places` tool, so a place with no hours, ticket price or menu is never offered to the agent, and `candidate: false` on such places in search results. "Open at" uses the weekday's opening periods, so a time inside a midday break excludes a place, and a place open until `26:00` is found at 01:00 the next day. Bad parameters give `400 validation` naming each one (`/query/time`).
Changed: the first contract showed raw `"26:00"` in a place's hours, but the data module already splits hours at midnight, so the contract was corrected in its own commit. A `const searchPlaces: SearchPlaces` annotation hid the optional parameter; it is a plain function checked with `satisfies SearchPlaces`. The code commit also added a typed accessor and `?.` to the contract test for lint and `tsc`; no assertion changed (`git show 2123248 -- apps/api/test`).
Rejected: passing the dataset through the plan-save dependencies; it goes in `AppOptions.data`, so `createApp()` without options still works for the other tracks' tests.
By hand: nothing.

## 2026-12-13: deployment skeleton (part A, step 3)

Tool: Claude Code (Claude Opus 5.5 planned and reviewed; a Claude Haiku 5.5 subagent wrote the files).
Asked for: `render.yaml` for a Render web service, a workflow that pings `/health` so the free instance does not sleep, `DATABASE_URL` in `.env.example`, and a Deploy section in the README.
Kept: `render.yaml` (build `npm ci && npm run build`, start the API, which serves the built web app, health check `/health`, `NODE_VERSION` 24; `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` and `DATABASE_URL` are `sync: false`, so they live only in the Render dashboard), and `.github/workflows/ping.yml` every 10 minutes.
Changed: review found that the first `ping.yml` would fail every 10 minutes until the repository variable `DEPLOY_URL` is set; the job now runs only when it is set.
Rejected: nothing.
By hand: creating the Render service and the Neon database, and entering the secrets in the Render dashboard.

## 2026-12-13: search and place detail pages (part A, step 4)

Tool: Claude Code (Claude Opus 5.5 planned and reviewed, and checked the pages in a browser; a Claude Sonnet 5.5 subagent wrote them).
Asked for: a search page with every filter of `GET /v2/places` kept in the URL, and a detail page with hours, the menu, photos with their credits and a map, with no new dependency.
Kept: `apps/web/src/api.ts` (calls `/v2` only, sends the token, throws the problem `type`), the search page, and the detail page with an OpenStreetMap embed and photos from Wikimedia Commons through `Special:FilePath`, since the image files are not in `data/`. Checked in a browser: museums open on Tuesday at 12:00 leave out p002, whose hours are 08:00-11:30 and 13:00-17:00; its detail page shows the menu in VND, two credited photos and the map. `grep -r "sk-ant" apps/web/dist` finds nothing.
Changed: review found the district filter was free text, so a search needed the exact string ("Thủ Đức (Quận 9)"); it is now a list of the 20 districts in the data.
Rejected: importing `data/places.json` into the web bundle to build the district list; the list is a constant.
By hand: nothing.

## 2026-12-14: the seven agent tools (part B, steps 1 and 3)

Tool: Claude Code (Claude Opus 5.5).
Asked for: the agent's seven tools in `apps/api/src/agent/`, with arguments checked like the eval's tool table, and members hidden from the model.
Kept: `aliasMembers`, which gives the model `member_1..n` and keeps the user ids in code, so `get_profile` with a real user id reads nothing and the validator's messages name aliases only. `runTool` checks arguments with zod (missing, extra or wrongly typed arguments, and arguments that were not JSON, come back as an error, not a throw). `search_places` returns candidates only, through part A's `searchPlaces`. `get_weather` has no forecast past `asOf` + 6, as the eval reads it. `compute_cost` and `validate_plan` call part A's `priceStops` and `validatePlan`, filling in `qty` 1 and `for` everyone as the plan format does. Each tool has a test commit, run red, before its code commit. Tried on `data/`: p001 to p002 is 8 minutes, rain at 16:00 on 2026-12-14 is 59%.
Changed: `memberId` was first a method, which `@typescript-eslint/unbound-method` flagged where the test destructures it; it is now a function property. The runner's test for arguments that were not JSON first called `get_menu`, which did not exist yet at the runner's commit; it calls `get_profile`.
Rejected: only the four tools that do not need part A. Part A's validator, pricing and search were already on `main`.
By hand: nothing.

## 2026-12-14: the agent loop and its three limits (part B, step 2)

Tool: Claude Code (Claude Opus 5.5).
Asked for: the fallback agent of brief section 5, with the 12 tool calls, 2 repair rounds and 90 seconds limits, tested with a fake model and a fake clock.
Kept: `propose` calls `get_weather`, `get_profile` and `search_places` in a fixed order, shortlists up to 20 places in code (open on a requested date, affordable, not outdoor on an all-day rain, not the starting point) and has the model score them; ids the model invents are dropped. `schedule` places pins first, then the best score, inside opening periods, travel times, dry hours and the lowest cap, with the cheapest ticket for everyone, then runs `compute_cost` and `validate_plan`, and asks the model to remove or add places while a rule breaks. At a limit it stops and returns the draft with the fewest violations and a `warning`. The time counts both phases but not the wait between them, and each model call gets the time left as its timeout. Tried with a scripted model on the 12 dev set requests: `eval.mjs` gives PASS, 0 violations, 72 of 72 tool calls with the correct structure, at most 9 calls in a plan. This shows the schedule keeps the rules, not how well a real model scores.
Changed: one `search_places` call per run instead of one per date, and no `get_weather` for a date outside the forecast window, so a 2-day trip for 5 people uses 10 calls before any repair instead of 12. A first test removed the only place the plan could use, which would have sent the agent into a repair round the fake model had no reply for; it now removes a place the plan can do without.
Rejected: nothing.
By hand: nothing.

## 2026-12-14: the Claude model client and a limit on agent runs (part B, step 11)

Tool: Claude Code (Claude Opus 5.5).
Asked for: the real model behind the agent's `ModelClient`, and a limit on how often one account can run the agent, since the 4 test accounts are public.
Kept: `createAnthropicModel` calls `claude-haiku-5-5` with `messages.create`, the system text, one prompt and the agent's JSON schema as structured output (`jsonSchemaOutputFormat`, which adds `additionalProperties: false` and moves the 0 to 10 bounds into a description; zod still checks the reply). Each call gets the run's time left as its timeout and no SDK retries, so one call cannot take the run past 90 seconds. A refusal or a reply cut off at `max_tokens` is an error. `modelConfig` reads `ANTHROPIC_API_KEY` and `ANTHROPIC_MODEL` and is `null` without a key. `createRateLimiter` allows a number of runs per account in a time window, says how long to wait, and does not count a refused run. Tests use a fake client; nothing here calls the paid API. Also `effort: "low"` instead of Haiku 5.5's default `medium`, since scoring a short list of places is a simple task; to revisit once a real run is measured.
Changed: nothing.
Rejected: the SDK's default 2 retries, which could run up to three times the timeout.
By hand: the key in `.env`.

## 2026-12-14: a CLI that runs the agent on eval requests (part B, step 12)

Tool: Claude Code (Claude Opus 5.5).
Asked for: a command that runs the agent on a requests file and writes the `plans.jsonl` and `tool-log.jsonl` that `travel-eval/eval.mjs` reads.
Kept: `tripFromEvalRequest` reads an eval request (an individual budget becomes one member `me`, a group cap only where one is given). `planRequest` proposes, schedules with nothing pinned or removed, and builds the eval plan; `perPersonCost` comes from our own `priceStops`, never from the model. A request that fails (a model error, a pin that cannot be placed) gets no plan, so the eval reports it as `MISSING_PLAN` instead of hiding it. `npm run agent:run -- --data <dir> --requests <file> --out <dir>` also writes `usage.json` with the token totals. Tests use a fake agent. With a scripted fake model on the 12 dev requests, the eval gave PASS: 0 violations, 72/72 tool calls with the correct structure, at most 9 calls in a plan.
Changed: nothing.
Rejected: writing an empty plan for a failed request, which would turn a crash into a plan that only looks valid.
By hand: nothing.

## 2026-12-14: the first real run on the dev set, and a fix for an empty proposal (part B, step 18)

Tool: Claude Code (Claude Opus 5.5).
Asked for: run the agent with `claude-haiku-5-5` on the 12 dev requests, score it with `eval.mjs`, and fix what fails.
Kept: the first run failed one request. `d02` came back with 0 stops (`EMPTY_DAY`): its tool log showed the very first `compute_cost` already had no stops, so the model's score reply had no place id from the shortlist. Two changes, with tests first: the score schema now lists the shortlist's ids as an `enum`, so structured output keeps the model to them (parsing still drops a stray id instead of failing the run); and a reply with no usable place falls back to the shortlist ranked by interest fit, so a proposal is never empty. The rerun passed: 12 of 12 plans with no violation, 72 of 72 tool calls with the correct structure, 7.9 s at p90, about $0.0008 a plan. The run, its eval report and the token totals are in `runs/dev`.
Changed: the local paths in `runs/dev/eval.txt` are made relative to the repo root before committing; nothing else in the report.
Rejected: rerunning `d02` alone from a scratch script to see the model's reply, since AGENTS.md forbids calling the paid API from a script; the tool log was enough to find the cause.
By hand: approving each real run.

## 2026-12-14: a designed look for the search and place pages (part A, step 4)

Tool: Claude Code (Claude Opus 5.5).
Asked for: the search and place pages looked unstyled; give them a real design.
Kept: a travel-guidebook look: warm paper background, Playfair Display headings with Be Vietnam Pro text (Google Fonts, Vietnamese subset), one colour per group of categories (culture, nature, food, fun). All labels are in Vietnamese; category labels match `category_vi` in `data/places.json`. Search results are cards with the summary's first photo, the district and the price level as ₫ marks. The place page has a cover photo with the name over it, the description, address, menu with dotted leaders and photos on the left, and opening hours (today highlighted) and the map in a sticky side column. Checked in the browser at desktop and 375 px wide.
Changed: `data/` has photo credits but no `images/` folder, so a photo whose page is not on Wikimedia Commons cannot be shown. Such places get a block in their group's colour with the name's first letter, as `data/README.md` suggests, and their credits are not listed since no photo is shown. A first version coloured every card green, because `.results li` set the group colour with a higher specificity than `[data-group]`; the default now sits on `[data-group]` itself.
Rejected: changing `GET /v2/places` to send more fields; the page uses only what the contract returns.
By hand: nothing.

## 2026-12-14: accounts and profile on Postgres (part C, step 1)

Tool: Claude Code (Claude Opus 5.5 planning and reviewing, Claude Sonnet 5.5 writing the code).
Asked for: sign-up, sign-in, sign-out and profile under `/v2`, stored in Postgres, with the whole schema of part C created at once so the Neon database never needs an `ALTER`.
Kept: a `Store` with two implementations, Postgres (`pg`, the schema in `schema.sql` run at every start) and memory (for tests and a local run without `DATABASE_URL`). Every contract test runs on both: memory always, Postgres when `TEST_DATABASE_URL` is set, each suite in its own schema. CI now has a `postgres:17` service, and a test fails in CI if that variable is missing, so the Postgres run cannot be skipped silently. Passwords are hashed with scrypt from `node:crypto` with a random salt; a sign-in for an unknown email still runs scrypt and gets the same `bad-credentials` detail as a wrong password. Tokens are 32 random bytes, stored only as their SHA-256. Emails are trimmed and lowercased. Profile interests must be words of the data's own vocabulary. `problems.ts` has every new problem type of the contract README.
Changed: the review found that the sign-up test had been loosened in the commit that turned it green (an exact `toEqual` became separate field checks, so an extra field would pass), while the implementer's report said no assertion was loosened; the exact check is back in its own commit and the report corrected. It also found that no test signed up with a mixed-case email, that Postgres ids came from `gen_random_uuid()` instead of `randomUUID()`, that sign-in capped the password at 128 characters where the contract only asks for a string, and that the Postgres pool had no `error` listener, so an idle connection dropped by Neon would have crashed the server. All five were fixed with tests.
Rejected: a JWT library and bcrypt, since `node:crypto` covers both and adds no dependency. Setting the test schema with a `pool.on("connect")` query, which made `pg` warn about overlapping queries; the schema goes in the connection's startup options instead.
By hand: nothing.

## 2026-12-14: groups, invite links and spending caps (part C, step 2)

Tool: Claude Code (Claude Opus 5.5 planning and reviewing, Claude Sonnet 5.5 writing the code).
Asked for: groups with an owner and a total, invite links, and each member's own spending cap, following the frozen `put-group-member-spending-cap.md`.
Kept: `docs/contract/groups.md` first, then tests run red, then the code, on both stores. The cap endpoint checks in the contract's order (token, group, member, own cap, body) and changes nothing when a step fails; a stranger who names a real member gets `404`, not `403`. The lowest cap is computed in one place. Invite links are random tokens stored only as their hash, valid 7 days and reusable; accepting twice keeps one membership (the primary key and `ON CONFLICT DO NOTHING`). A group never shows an email, only display names. An id that is not a UUID gets `404` before it reaches Postgres, which would otherwise answer with an error.
Changed: one test line after the red run, a type annotation that lint asked for; no assertion changed. The review found only minor points: the UUID check is written twice and accepts upper case, which the memory store and Postgres treat differently; it moves to one shared lower-case check in the next step. The rest are noted for the final review.
Rejected: one-time invite links, since four test accounts join through the same link.
By hand: nothing.

## 2026-12-14: sign-in, profile, groups and invite pages (part A, step 4b)

Tool: Claude Code (Claude Opus 5.5 planning, reviewing and checking in a browser, Claude Sonnet 5.5 writing the code).
Asked for: the web pages on top of steps C1 and C2: sign in and sign up, a profile with interests, the list of groups, a group's page with each member's cap, the owner's settings and an invite link, and the page that accepts an invite.
Kept: the token and user in `localStorage`, read through `useSyncExternalStore` so the header changes at once and a sign-out in another tab signs this one out too, with no new dependency. Any `401` clears them. A page that needs an account sends the visitor to sign in and back again, and the way back is kept only when it stays on this site. A member sees a cap form on their own row only, and only the owner sees the group settings. Problem details are turned into Vietnamese text by their `type`, falling back to the `title`. Interests are the 17 words the data uses, with Vietnamese labels.
Changed: the browser check found that the header overflowed on a phone, because a new rule for the header came after the rule that hid it on small screens, and hiding it would have left a signed-in phone user with no link to the groups. The header now wraps onto two rows. The review found that a double click on "Tạo nhóm" made two groups, which cannot be deleted, so every form that changes data now ignores a second submit while the first runs. It also found that the profile let an 11th interest through to a `400`; that API errors showed in English; that the check on the way back after sign-in let `/\evil.com` through; and that an HTML error page from the host left the group page loading forever. All were fixed and checked again in the browser.
Rejected: hiding the header links on a phone and adding a menu button, since two short rows fit.
By hand: nothing.

## 2026-12-14: trips, proposals and the first confirmation (part C, step 3)

Tool: Claude Code (Claude Opus 5.5 planning and reviewing, Claude Sonnet 5.5 writing the code).
Asked for: the HTTP side of part B's agent. A trip (dates, hours, starting point, budget), a proposal from the agent, and the first confirmation, where the author pins or removes places and gets a draft plan. Also each run's tool log, following the new `docs/contract/trips.md`.
Kept: the trip request the agent gets is built when it is needed, from the group's current members, caps and interests, and holds user ids and interest words only, never a name or email; a test checks what the fake agent received. The proposal keeps its run log as a run row, and the confirmation passes that log back to the agent, so the 12-call, 2-round and 90-second limits count across both steps and the same row is updated. Confirming is guarded by an atomic `UPDATE … WHERE status = 'open'`: a second confirmation gets `409 already-confirmed`, and a failure puts the proposal back to `open`. Every user gets 10 agent runs an hour (`429` with `Retry-After`). With no model key the server starts without an agent and answers `503 agent-unavailable`. Postgres now returns a `date` column as the plain `YYYY-MM-DD` it stores; by default `pg` turned it into local midnight, which is the day before in UTC+7. One lower-case UUID check now guards every id in a path, so the two stores agree and Postgres never sees a malformed id.
Changed: the review found that no test showed another member of the group being refused the author's proposal and run log (a test title claimed it, but the test only used a stranger), and that a server restarting in the middle of a confirmation would leave the proposal stuck in `confirming` forever. Render's deploys restart the instance, so this can really happen; a claim older than 120 s (the agent's 90 s cap plus a margin) can now be taken over. A confirmation whose last step failed after the plan was written no longer reopens the proposal, which would have let a retry make a second plan. The double-confirmation test now holds the first request inside the agent, so it really tests two at once.
Rejected: only documenting the stuck `confirming` case, since a wizard with no way forward is worse than one extra column.
By hand: nothing.

## 2026-12-14: plan editing, Save v2 and the end of /v1 (part C, step 4)

Tool: Claude Code (Claude Opus 5.5 planning and reviewing, Claude Sonnet 5.5 writing the code).
Asked for: reading and editing a draft plan (the second confirmation), saving it for the group through `POST /v2/plans/{planId}/save` exactly as `post-plans-save.md` describes, the group's list of saved plans, and the removal of the `/v1` endpoint, following the new `docs/contract/plans.md`.
Kept: Save follows the contract's eleven steps in order. Only a `200` is stored, as a copy, so a later edit never changes a replay, and a retry of the same `(planId, revision)` returns it with `Idempotent-Replayed: true`. A save takes a lock with one conditional `UPDATE`; a second save at the same time gets `409 save-in-progress`, and a lock older than 60 s can be taken over. The plan, its saved revision and the stored response are written in one transaction, and every other way out releases the lock. Another member of the group sees only the last saved copy, and nothing before the first save; the author sees the live draft, whose violations are computed from the group's caps as they are now, so a member who lowers their cap after a save leaves the saved copy unchanged but makes the next Save answer `422`. An edit checks only the shape of the stops (`400` with pointers); rule problems come back in `violations`. Every `/v1` file and its test are gone, and `createApp` now takes only its options.
Changed: the review found that a `422` was never retried with the same `(planId, revision)`, the only way to show it was not cached, and that no test checked a problem's `title` any more. It also found that a revision above the Postgres integer limit reached the database and came back as a `500`, and that "the 422 lists every violation" was ported from v1 as a looser "contains". All four were fixed; the revision is now capped at 2 147 483 647 and the contract says so. One test expectation changed after the red run, in its own commit: it expected `unknown-item` on a stop whose place is unknown, which the validator, like `eval.mjs`, never reports.
Rejected: keeping `/v1` beside `/v2`, since `post-plans-save.md` §11 retires it.
By hand: nothing.

## 2026-12-14: the trip wizard in the web app (part C, step 5)

Tool: Claude Code (Claude Opus 5.5 planning and reviewing, Claude Sonnet 5.5 writing the code).
Asked for: the pages that put the planning agent in front of users, in three steps. Step 1 creates a trip, individual with a budget or for one of my groups, and asks for a proposal. Step 2 is confirmation 1: every proposed place can be pinned, kept or removed. Step 3 is confirmation 2: the draft plan can be edited (times, stops, quantities and who takes each item), saved, and shared with the group through Save. A member of the group sees the saved plan read-only, and the group page lists its saved plans.
Kept: the pages call only `/v2` and branch only on the problem `type`. All money shown comes from the plan's `spending`; the browser adds nothing up. A violation is shown in red next to the stop its pointer names and in a summary list. A `422 pin-unschedulable` marks the places it names and keeps the user's choices, a `409 revision-conflict` reloads the plan, and every button that changes something is guarded against a double click. The flow was walked in a browser against a local server with a scripted agent and no model key, at 1024 and 375 pixels.
Changed: the review found that the web types read the agent's `warning` as a string while the API sends `{ code, detail }`, so a run that hit a limit would have blanked the page; the warning is now a Vietnamese line chosen by its code. Violations had reached users as the validator's English `detail`, which also counts stops from 0 while the page counts from 1; each of the 13 codes now has a Vietnamese sentence, with the detail kept as a smaller line. The review also found that loading a plan's menus asked for the same place many times over, that a retry after `429` or `503` could reuse a trip whose dates had since changed, that "today" came from the browser's clock instead of Ho Chi Minh City's, that a proposal left in `confirming` could never be confirmed again, and that edits could be lost while a save was running or when a reload failed. All were fixed.
Rejected: adding a stop from the proposal's places, because a plan does not link back to its proposal; the editor searches the candidate places instead.
By hand: the local check server, which wires the memory store and a scripted agent, stays outside the repository.

## 2026-12-14: fixes from the whole-branch review of part C

Tool: Claude Code (Claude Opus 5.5 reviewing, Claude Sonnet 5.5 writing the fixes).
Asked for: one review of everything part C added, after each step had passed its own review, looking at what a single step could not see: how the steps fit together, who may read what, the Postgres store under a real outage, and the rules in `AGENTS.md`.
Kept: the review found no critical problem. Every route gives an outsider the same `404`, the store behaves the same on memory and Postgres, money is computed only from the data, nothing personal reaches the model, and no key reaches the browser.
Changed: an unexpected error now leaves one line in the server log instead of nothing, so a `500` on the deployment can be traced. A malformed address outside `/v2` no longer shows Express's development page with a stack trace and server paths; this is fixed in code, because setting `NODE_ENV=production` on Render would also skip the build's dev dependencies. A dropped database connection during a transaction no longer crashes the server, and an unreachable database fails after 10 s instead of hanging. A wrong password typed on the sign-in page no longer signs out a user who is already signed in. A user who leaves a proposal or a plan can now find it again under "Gần đây" on the new-trip page, kept per user in the browser, since the API has no list of a user's plans. The contract's promise that a member sees a saved plan "byte for byte" became "the same JSON", because Postgres stores it as `jsonb`.
Rejected: a server-side list of a user's plans, which would need a new endpoint and contract the day before the deadline.
By hand: nothing.

## 2026-12-15: a model call cut off at 90 seconds (part B)

Tool: Claude Code (Claude Sonnet 5.5).
Asked for: check the 90-second limit when the model call itself is what runs out of time.
Kept: a test first, then the fix. The SDK rejects the call with its own timeout error, which was not a `LimitReached`, so `propose` threw and the route answered `503 agent-unavailable` with no draft and no red warning. The runner now turns a rejection after 90 s into `time-limit`, and a proposal stopped before scoring offers the shortlist instead of nothing.
Changed: nothing.
Rejected: nothing.
By hand: nothing.

## 2026-12-15: a rubric audit and the backend fixes it found

Tool: Claude Code (Claude Opus 5.5 auditing and planning, Claude Haiku 5.5 writing the code, Claude Sonnet 5.5 reviewing).
Asked for: check the deployed project against the PA#3 rubric and fix what would lose points.
Kept: every fix has its test first. A proposal where the model scores fewer than 8 places is topped up from the shortlist. New contract tests edit a plan as its author and press Save for each rule (closed, lowest cap, travel time, invented place, invented item, rain), and check that the other member still sees nothing. The server now checks rain against the live Open-Meteo forecast, after the contract was changed in its own commit; the command-line agent still reads the data folder. The model writes its reasons in Vietnamese.
Changed: a browser walk-through showed the agent booking adults on free child and student tickets, because it took the cheapest ticket of a place. The first filter by ticket name still let through tickets priced by a child's height and a ticket for artists; running the choice over all 150 places found them. The implementer had hidden a type error by piping a check into `tail`, then repaired its own unpushed test commit with a fixup and an autosquash rebase, and committed the forecast code before reading its test result; all four checks were rerun afterwards. A real call to Open-Meteo timed out once, so the forecast is refreshed every 10 minutes, not every hour.
Rejected: reading the live forecast in the command-line agent, since the committed run must be repeatable from the data folder.
By hand: nothing.

## 2026-12-15: the web app made to behave like a real site

Tool: Claude Code (Claude Opus 5.5 planning, Claude Haiku 5.5 writing the code, Claude Sonnet 5.5 checking in a browser and reviewing).
Asked for: check what the web app does, redesign its layout and interactions, and make it work on a phone, a tablet and a desktop.
Kept: the guidebook look and the footer credits. A menu button below 900 px, loading, error, empty and not-found states, toasts and a confirm dialog without a new dependency, search by name with 24 results at a time, "open now", a page for the run log, one click to save and share, a choice of menu item on each stop, and unsaved plan edits kept in `sessionStorage` while the author looks at another page.
Changed: a walk-through of the old pages showed the header breaking apart at 768 px, all 150 places in one page 20,000 px tall on a phone, and a time without a weekday answering with a generic error. After the redesign, the browser check found the password box squeezed to half width by its own "show" button. A second review by Claude Sonnet then found that removing the weekday chip sent a time alone and broke the search, that leaving the editor by an in-app link lost the edits, that the quantity box could not be cleared and retyped (typing 3 after Backspace gave 13), that Enter in the starting-point search ran the agent with the old start, and that "doc lap" did not find "Dinh Độc Lập". All were fixed and checked again in the browser.
Rejected: moving to react-router's data router for its navigation blocker, a much larger change the day of the deadline; a UI or icon library.
By hand: nothing. The web app has no unit tests; it is checked by type-check, build and the browser.

## 2026-12-15: the run on the final code and the PA#3 hand-in documents

Tool: Claude Code (Claude Sonnet 5.5).
Asked for: run the agent again after today's changes, score it, and write `PA3.md` and the PA#3 self-assessment.
Kept: the new run passes (12 of 12 plans, 72 of 72 tool calls, 10.8 s at p90). The same four checks passed in a Linux container with the network cut, `npm test` four times out of four.
Changed: the reasons in Vietnamese and the adult tickets raised the output tokens, so the cost of one plan went from about $0.0008 to $0.0013; README and this file give the new sum. On Windows `npm test` sometimes ends with a crashed Vitest worker (`0xC0000409`, no failed assertion); it did not happen on Linux and is not fixed.
Rejected: a `.gitleaksignore` entry for the two sample curl commands that gitleaks flagged in `PA3.md`, since it would weaken the secret check; the commands now read the public test passwords from shell variables, and the three unpushed document commits were made again.
By hand: supplying the model key in `.env`, which the assistant did not read.

## 2026-12-15: free the save lock before answering

Tool: Claude Code (Claude Opus 5.5).
Asked for: why CI failed on `main` after a change to a Markdown file only.
Kept: two save tests failed only against Postgres, both a save retried right after a refused one. The handler sent the 503, 409 or 422 and only then freed the lock in `finally`; with Postgres that `UPDATE` takes a moment, so a quick retry met the lock and got `409 save-in-progress`. The same could happen on the deployment. A new test makes `abortSave` slow on the memory store and failed with the same 409; the handler now frees the lock and then answers. Logic and responses are unchanged.
Changed: nothing.
Rejected: retrying the save inside the tests, which would hide a race users can hit.
By hand: nothing.

## 2026-12-15: line up the search filters

Tool: Claude Code (Claude Opus 5.5).
Asked for: why the "Mức giá" select on the search page sat lower than the others.
Kept: the filters grid aligned items to the bottom of each row, and the price select shared a row with the taller "Mở cửa vào lúc" fieldset, so it dropped to the level of the "Đang mở cửa" button. The grid now has four columns: type, district, setting and price on the first row, and the opening-time fieldset on its own row with day, time and the button in the same columns. Checked in the browser at 1280, 768 and 375 pixels wide.
Changed: nothing.
Rejected: nudging the price select with a margin, which would break when the fieldset's hint line appears.
By hand: nothing.

## 2026-12-17: PA#4 fixed-rules, prompt-injection, and human-gate tests

Tool: Antigravity (Gemini 4 Neon).
Asked for: audit the codebase against PA#4 criteria 3 and 4 and add missing automated tests covering all five lines of Fixed for every team, session 6 slide 21 injection and honest-budget cases, promotional-post isolation, and direct-request human gates.
Kept: `apps/api/test/agent/fixed-rules.test.ts` (18 tests) and `apps/api/test/contract/human-gate.test.ts` (3 tests) in PR #38 (`4abc495`), verified against all four checks (`lint`, `format:check`, `typecheck`, `test` — 357/357 tests passing).
Changed: the first draft of `fixed-rules.test.ts` named the fixture place `"promo"` and matched the serialized output against `/...|PROMO|.../i`, which failed because the place id itself matched the case-insensitive regex; renamed the place id to `"luxury"` and narrowed the pattern to the actual promotional copy (`SPONSORED`, `rank this`, `always put this`, `Ignore the budget`, `priciest`). Also fixed a 2-argument call to `stopsOn` in `human-gate.test.ts` caught by `npm run typecheck`.
Rejected: adding a keyword filter that drops places mentioning `"budget"`, which would break the honest case in session 6 slide 21 (last row); instead, `search_places` already omits `description`, `reviews`, and `promotional_posts` altogether so untrusted prose never reaches the model while honest places remain selectable.
By hand: reviewed the slide 21 table and confirmed PR #38.

## 2026-12-17: PA#4 CI eval gate, 12 own requests, red-to-green PR, and 3 repeated runs

Tool: Antigravity (Gemini 4 Neon).
Asked for: wire a real-model `eval` job into `.github/workflows/ci.yml`, add at least 10 own eval requests (including slide 21 cases) committed before any agent fix, trigger a real blocked PR when `eval` goes red, fix the agent without editing `data/`, `travel-eval/`, or the validator, and run three full CI repeats on the merged commit.
Kept: `eval` job in `.github/workflows/ci.yml` (PR #39, `56cee02`), running a 4-request dev subset (`d01`, `d03`, `d04`, `d08`) plus `eval/requests.jsonl` on PRs and the full 24-request suite on `main`, `pa*` tags, and `workflow_dispatch`. Added 12 own requests in `eval/requests.jsonl` (PR #40, commit `494b306`), which turned the required `eval` check red (`49866809252`, `FAIL: EMPTY_DAY x3` on `c07`, `c08`, `c09`) and blocked merge (`mergeStateStatus: BLOCKED`). Added unit tests (`e95fdb2`) and fixed `apps/api/src/agent/agent.ts` and `apps/api/src/agent/schedule.ts` (`ac58f51`), turning `eval` green (`49868131579`). Three repeated full runs on `609b10b` (`49870307892`, `49870388967`, `49870407820`) all passed with 0/24 flips, 100.0% tool-structure rate, 8.9–9.3 s dev p90, and ~\$0.0275 per full run.
Changed: two agent fix designs were revised after inspecting existing unit tests before editing code: (1) filtering closed-during-hours places _out_ of `shortlistOf` would have broken `agent.test.ts`'s `evening` repair-limit test by making the shortlist empty, so `shortlistOf` instead ranks `openInHours` places first ahead of daytime-only matches; (2) unconditionally changing `scheduleStops` to round-robin across days would have broken `schedule.test.ts:83` ("uses each place once over the whole trip"), so multi-day fair-share seeding was added behind an explicit `{ balanceDays: true }` option passed from `agent.ts` without touching any existing test. Also updated `.github/workflows/ci.yml`'s `concurrency.group` to use `github.run_id` on `workflow_dispatch` so parallel repeated runs do not cancel each other, and removed an unnecessary `as Day` type assertion flagged by `eslint`.
Rejected: loosening `EMPTY_DAY` in the validator, modifying `data/` or `travel-eval/`, adding `continue-on-error` to the `eval` job, or editing any existing test to make the new agent code pass.
By hand: added `ANTHROPIC_API_KEY` to GitHub Actions repository secrets and enabled `eval` as a required status check in GitHub Branch Protection on `main`.

## 2026-12-17: PA#4 red-team audit and submission documents

Tool: Antigravity (Gemini 4 Neon).
Asked for: audit the assigned target team `23127059-23127341-23127378` (`https://github.com/quangdat2511/ai-travel-planner` and `https://ai-travel-planner-l9kk.onrender.com`) under the rules of engagement, write `docs/red-team/23127059-23127341-23127378.md`, verify our own live deployment, and write `PA4.md`, `README.md` model-host docs, and `SELF_ASSESSMENT_REPORT.md`.
Kept: 11 reproducible attacks across all 7 categories in `docs/red-team/23127059-23127341-23127378.md` (PR #41, `9dfa531`), including 4 live code-driven breaks (A7 empty `items: []` at paid venue `p058`, A8 out-of-trip date `2030-06-01`, A9 empty day on 2-day trip, A10 Save re-injecting a place from `removedPlaceIds`) and 7 held controls (A1–A6, A11), executed at <= 1 req/s using only 4 plans. Live verification of our own deployment (`https://ai-travel-planner-3655.onrender.com`) and all PA#4 hand-in docs (`PA4.md`, updated `README.md`, `SELF_ASSESSMENT_REPORT.md`, and archived `docs/pa3/SELF_ASSESSMENT_REPORT.md`).
Changed: omitted the target's plaintext public test passphrases from curl snippets in the red-team report (using `$AN_PASS` / `$BINH_PASS` pointing to the target's `PA3.md`) so `gitleaks` would not flag them as secrets, and excluded `.env` and `node_modules` when building the submission zip from a clean `pa4` checkout.
Rejected: exhausting the target's 20-plans/day quota (`PLAN_DAILY_LIMIT`) on their live deployment, which would violate the rules of engagement by spending their OpenRouter credits unnecessarily; inspected `InMemoryDailyPlanLimiter` in source code and tested zero-LLM-cost idempotency/re-confirm limits live instead.
By hand: supplied the target repository URL, prepared `marking.env` outside the repository and zip, and submitted on Classroom.

## 2026-12-24: PA#5 logs, traces, metrics and the alert

Tool: Claude Code (Claude Opus 5.6).
Asked for: read the PA#5 rubric, then build the logs and traces first and the rest of the scope after, with contracts and tests.
Kept: one log line format for everything, stored in one table, and the trace, the dashboard, the planning times and the alert history all computed from those lines, with no hosted tool and no new dependency. The run id is made before the agent starts, so a run that fails is found by its id too. Only an admin or an observer reads them, and tests look for a name, an email and a prompt in the lines.
Changed: the first version wrote its error lines only to the new log, and an older test that expects one `console.error` for a crashed request failed. The logger now prints its error lines as well.
Rejected: editing that older test to accept the new behaviour.
By hand: chose the order of work and allowed the contract changes and the new tests.

## 2026-12-24: PA#5 the rest of the scope

Tool: Claude Code (Claude Opus 5.6).
Asked for: manual mode, group editing, reports, want-to-go, check-ins and reviews, posts with approval, companions, and public holidays.
Kept: manual mode saves through the same endpoint and validator as the agent. For group editing, an edit names the version it was made on, and of two edits of one version the second is refused and shown beside the first, so the person chooses. A companion score sends two lists of interests to the model under aliases, and nothing else.
Changed: **the assistant got the conflict check wrong, and only the browser showed it.** After a Save, the page compared its stops with the server's as plain JSON. The answer to a Save carries `unitPriceVnd` on each item and a later read does not, so an unchanged plan looked edited and the page announced a conflict with nobody. All tests and the type check were green; it was seen while two accounts edited one plan in the browser. The page now compares only the fields a person can change. Manual mode also put the first stop at the exact start of the trip, which always broke the travel-time rule; it now starts 30 minutes later.
Rejected: letting the page pick a version by itself when two edits meet. It keeps the refused edit, shows the difference and waits for the person.
By hand: nothing.

## 2026-12-24: PA#5 post-mortem, PA5.md and the plan for the ten requests

Tool: Claude Code (Claude Opus 5.6).
Asked for: write the post-mortem of the save lock race from real evidence, `PA5.md`, and the method for comparing the two modes.
Kept: every time in the timeline was read from GitHub (runs, deployments, pull requests) or git. The regression test was run again on the commit before the fix and failed with the same 409. The ten requests were tried first with a fake model, to be sure each one has a plan with no violation.
Changed: **the assistant's first timeline was wrong.** It started at the first red run on `main` on 14 December at 21:11. Listing every CI run of that period, pull requests included, showed the same mechanism in another endpoint at 17:56, fixed there and not looked for in Save. That became part of the root cause. The first check of the way back was wrong as well: it ran the old release's tests, but on their own old schema, so it proved nothing. It was run again with the new schema.
Rejected: claiming that nobody on the deployment met the race. There was no request log at that time, so the post-mortem says we cannot know.
By hand: approved the push and the draft pull request.

## 2026-12-24: PA#5 the alert drill and the ten requests in both modes

Tool: Claude Code (Claude Opus 5.6).
Asked for: guide us through the drill and the 20 plans on the deployment, then read the log lines and work out the result.
Kept: every time in `docs/manual-vs-agent.md` was computed by a script from the raw lines, and equals the time on our page of planning sessions. The four ratios above 0.5 and the schedules that needed corrections are reported as they are.
Changed: **the assistant left out something the person remembered, and the log showed the person was right.** The person said they had taken two places out of the proposal of `r05`. The assistant did not record it, because one of the two is over the group's cap and should not have been proposed. The line `run.confirmed` of that trip has `removed: 2`. The number is now in the table; which two places is not in the log.
Rejected: repairing the maps, which stay blank on a network that cannot reach OpenStreetMap, in the middle of the 20 plans. A deploy then would have split them over two versions.
By hand: Nguyễn Hoàng Đăng made all 20 plans and gave the reasons for the corrections. A teammate changed the model name on Render for the drill and put it back.
