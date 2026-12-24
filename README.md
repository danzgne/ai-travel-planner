# AI Travel Planner

Class project for CSC13114 (23KTPM1): an agent that builds a day-by-day schedule and spending plan for a trip in Ho Chi Minh City, working only through backend tools.

Deployment: <https://ai-travel-planner-3655.onrender.com>. The test accounts and how to check the milestone are in [`PA3.md`](PA3.md).

## Layout

- `apps/api`: the backend (Express 5, TypeScript run directly by Node). It also serves the built web app.
- `apps/web`: the web app (React and Vite).
- `data/`: the place data the product owners shared, commit `50d277c` of `DuyITLOR/ai-travel-planner`, plus the frozen forecast. Never edited.
- `travel-eval/`: the class eval, as published. Never edited.
- `eval/`: the team's 12 own eval requests (`eval/requests.jsonl`) run alongside the dev set in CI.
- `docs/contract/`: the API contracts. `docs/contract/README.md` lists every `/v2` endpoint.
- `docs/red-team/`: PA#4 red-team report on the assigned target team.
- `AGENTS.md`: rules and permissions for coding assistants (`CLAUDE.md` imports it).
- `AI-LOG.md`: what the assistants did, and what we kept, changed or rejected.

## Requirements

- Node.js 22.18 or newer (CI uses the version in `.nvmrc`)
- npm

## Setup

```bash
npm ci
```

## Checks

Each check is one command. CI (`.github/workflows/ci.yml`) runs these exact commands on every pull request, on `main` and on `pa*` tags.

| Check        | Command                |
| ------------ | ---------------------- |
| Lint         | `npm run lint`         |
| Format check | `npm run format:check` |
| Type check   | `npm run typecheck`    |
| Tests        | `npm test`             |

`npm test` needs no network, model key or database. When `CI` is set it also expects `TEST_DATABASE_URL`, so the Postgres tests cannot be skipped silently in CI.

`npm run format` rewrites files to match the formatter. CI also runs gitleaks on the new commits of every push and pull request to catch secrets, and runs the required `eval` job (`npm run agent:run` + `travel-eval/eval.mjs`) with the real model.

## Model and secrets

- The agent uses Anthropic `claude-haiku-5-5`, called only from `apps/api`. The key never reaches the browser.
- **Model host (for held-out container proxy):** `api.anthropic.com` (HTTPS, port 443).
- Required environment variables for the agent command: `ANTHROPIC_API_KEY` (and optional `ANTHROPIC_MODEL`, defaulting to `claude-haiku-5-5`).
- The Anthropic API key belongs to its own Claude Console workspace with a spend limit of **$5 per month**, so a runaway loop cannot cost more than that.
- Copy `.env.example` to `.env` and fill it in. `.env` is git-ignored, and CI runs gitleaks on every push and pull request. In CI, `ANTHROPIC_API_KEY` lives in GitHub Actions repository secrets, never in a file.

## Run locally

```bash
npm run dev
npm run dev:web
```

The first command starts the API on `http://localhost:3000` (set `PORT` to change it). The second starts the web app on `http://localhost:5173`, which sends `/v2` requests to the API.

Without `DATABASE_URL` the API keeps accounts in memory and loses them on restart. For the Postgres store, start one (`docker run -d --name atp-pg -e POSTGRES_PASSWORD=test -p 5433:5432 postgres:17`) and set `DATABASE_URL=postgres://postgres:test@localhost:5433/postgres`. Set `TEST_DATABASE_URL` to the same URL to run the store tests against it as well; CI always does.

To run it as it is deployed, build the web app and start the API, which then serves it:

```bash
npm run build
npm start --workspace @ai-travel-planner/api
```

## Run the agent on the dev set (and held-out requests)

```bash
npm run agent:run -- --data data --requests travel-eval/dev-set/requests.jsonl --out runs/dev
cd travel-eval && node eval.mjs --data ../data --requests dev-set/requests.jsonl \
  --plans ../runs/dev/plans.jsonl --tools ../runs/dev/tool-log.jsonl
```

To score any held-out request file `<requests.jsonl>`, replace `--requests` and `--out`:

```bash
npm run agent:run -- --data data --requests <requests.jsonl> --out <out-dir>
```

The command reads `ANTHROPIC_API_KEY` (and optional `ANTHROPIC_MODEL`, default `claude-haiku-5-5`) from the environment or `.env`, and connects **only** to `https://api.anthropic.com`. It writes `plans.jsonl`, `tool-log.jsonl` and `usage.json` (token totals) to `<out-dir>`.

The committed PA#3 run in [`runs/dev`](runs/dev) passes the eval ([`eval.txt`](runs/dev/eval.txt)): 12 of 12 plans with no violation, 72 of 72 tool calls with the correct structure, 10.8 s at p90, 10.8 s for the slowest plan and at most 9 tool calls in a plan. For PA#4 CI repeated runs (dev + 12 own requests = 24 requests, 8.9–9.3 s p90, 100% tool structure, ~\$0.0275 per full CI run), see [`PA4.md`](PA4.md).

**What one plan costs.** The run used 23,436 input and 25,848 output tokens of `claude-haiku-5-5` for 12 plans ([`usage.json`](runs/dev/usage.json)), at $0.10 and $0.50 per million tokens:

- input: 23,436 × $0.10 / 1,000,000 = $0.00234
- output: 25,848 × $0.50 / 1,000,000 = $0.01292
- total $0.01527, so **one plan costs about $0.0013**.

## Reading a run log

The author of a trip reads `GET /v2/runs/{runId}`, or follows the run-log link on the proposal page (`/runs/{runId}`): every tool call, each repair round, the token counts and the exact prompts.

## Operations

- `GET /version` and the page footer show the deployed commit.
- Admin and observer accounts open `/ops`: the dashboard and SLO, the logs by any id, the trace of a run, the planning sessions and the alert history. What each line holds is in [`docs/contract/observability.md`](docs/contract/observability.md).
- `node --env-file=<file> apps/api/src/cli/marking-accounts.ts <site URL>` creates one account per role on the database of `DATABASE_URL` and writes the git-ignored `ACCESS.md`.

## Deploy

- Render runs the app as a web service from `render.yaml` (New, then Blueprint, then this repo).
- In the Render dashboard, set `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` and `DATABASE_URL` (Neon Postgres). Optional: `ALERT_WEBHOOK_URL` (a Discord webhook the SLO alert posts to) and `MODEL_SPEND_CAP_USD` (the cap the dashboard shows, default 5). Never put them in the repo or in a `VITE_` variable.
- The health check is `/health`.
- The `Ping deployment` workflow calls `$DEPLOY_URL/health`. It is scheduled every 10 minutes, but GitHub runs it only every few hours (25 runs from 19 to 24 December 2026), so it does not keep the free instance awake. An uptime monitor outside the repository does: it calls `/health` every 5 minutes. Set the repository variable `DEPLOY_URL` to the Render URL.
