# AI Travel Planner

Class project for CSC13114 (23KTPM1): an agent that builds a day-by-day schedule and spending plan for a trip in Ho Chi Minh City, working only through backend tools.

## Layout

- `apps/api`: the backend (Express 5, TypeScript run directly by Node). It also serves the built web app.
- `apps/web`: the web app (React and Vite).
- `data/`: the place data the product owners shared, commit `50d277c` of `DuyITLOR/ai-travel-planner`, plus the frozen forecast. Never edited.
- `travel-eval/`: the class eval, as published. Never edited.
- `docs/contract/`: the API contracts. `docs/contract/README.md` lists every `/v2` endpoint.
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

`npm run format` rewrites files to match the formatter. CI also runs gitleaks on the new commits of every push and pull request to catch secrets.

## Model and secrets

- The agent uses Anthropic `claude-haiku-5-5`, called only from `apps/api`. The key never reaches the browser.
- The Anthropic API key belongs to its own Claude Console workspace with a spend limit of **$5 per month**, so a runaway loop cannot cost more than that.
- Copy `.env.example` to `.env` and fill it in. `.env` is git-ignored, and CI runs gitleaks on every push and pull request.

## Run locally

```bash
npm run dev
npm run dev:web
```

The first command starts the API on `http://localhost:3000` (set `PORT` to change it). The second starts the web app on `http://localhost:5173`, which sends `/v2` requests to the API.

To run it as it is deployed, build the web app and start the API, which then serves it:

```bash
npm run build
npm start --workspace @ai-travel-planner/api
```

## Deploy

- Render runs the app as a web service from `render.yaml` (New, then Blueprint, then this repo).
- In the Render dashboard, set `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` and `DATABASE_URL` (Neon Postgres). Never put them in the repo or in a `VITE_` variable.
- The health check is `/health`.
- The `Ping deployment` workflow calls `$DEPLOY_URL/health` every 10 minutes so the free instance does not sleep. Set the repository variable `DEPLOY_URL` to the Render URL.
