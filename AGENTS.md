# AI Travel Planner: rules for coding assistants

## Stack

- npm workspaces. `apps/api`: Express 5 on Node 22.18+, TypeScript run directly by Node (no build step).
- `apps/web`: React 19 + Vite 8, built and served by `apps/api`. It calls the API under `/v2` only and holds no model key.
- Vitest + supertest for tests, ESLint (typescript-eslint, type-aware), Prettier, `tsc`.
- TypeScript stays on 6.0.x: typescript-eslint 8 does not support TypeScript 7.
- Model: Anthropic `claude-haiku-5-5`, called only from `apps/api`.

## Commands

Run from the repo root. CI runs exactly these, and all four must pass before a task is done.

- `npm run lint`
- `npm run format:check` (fix with `npm run format`)
- `npm run typecheck`
- `npm test`

## Conventions

- A contract in `docs/contract/<endpoint>.md` wins over the code. Change a contract only in its own commit that says why.
- Errors are RFC 9457 problem details (`application/problem+json`). Clients branch on `type`, never on `title` or `detail`.
- Money is an integer number of dong (`...Vnd`).
- Relative imports end in `.ts`. No enums, namespaces or parameter properties (`erasableSyntaxOnly`).
- `CLAUDE.md` stays an `@AGENTS.md` import. Git on Windows checks symlinks out as plain text (AI-LOG 2026-11-25, "rules file, permissions and secrets").
- Commits are `operation: content` (feat, fix, refactor, test, docs, chore). Every change reaches `main` through a PR with green checks.

## Never

- Put a model key anywhere the browser can load it, including any `NEXT_PUBLIC_` or `VITE_` variable. Keys live in `apps/api` only; the deployed JS gets searched for them.
- Call a real model in unit or contract tests. Use a fake model client.
- Edit any file under `data/` or `travel-eval/`, `eval.mjs` included. They are graded against the published copies. If one looks wrong, stop and say why.
- Loosen a validator rule or edit a test to make a check pass, least of all in the commit that turns it green (`git log -p` on the validator and its tests shows it). If one looks wrong, stop and say why.
- Use a total or per-person cost the model returned. Code computes all money from the plan's stops and items.
- Let `get_profile` or `search_places` reach a member outside the current trip. Resolve the model's `member` arg against the trip of the signed-in user, so an injected id reads nothing.
- Treat a limit as just a red `warning`. At a limit the agent stops and returns its best draft, which reaches the group only when the author presses Save, and `POST /v2/plans/{planId}/save` still runs the validator.
- Write `toolCalls` or `seconds` in `plans.jsonl` from anything but the run itself. `toolCalls` equals that request's lines in the tool log (`eval.mjs` reports `TOOL_COUNT_MISMATCH`).
- Send names or email addresses to a model. Only places and interests.
- Make a CI step unable to fail (`|| true`, `continue-on-error`, skipped tests).
- Store a replay that points at the live plan. Copy the response when recording the save (AI-LOG 2026-11-26, "implement the plan-save endpoint").
- Prove a failed save is uncached with a different key. Retry the same `(planId, revision)` (AI-LOG 2026-11-26, "write the plan-save contract tests").

## Permissions

Enforced for Claude Code in `.claude/settings.json`. Other tools follow this list as written.

- Allowed: read the code; run the four checks and `npm run format`; `git status`, `git diff`, `git log`; read PRs and CI runs with `gh`.
- Ask first: adding or upgrading a dependency; `git commit`, `git push`, opening or merging a PR; editing `.github/`, `apps/*/test/`, `docs/contract/`, `.claude/` or this file.
- Never: read or print `.env` or any key; force-push or push to `main`; change branch protection or repo settings; `rm -rf`; call a paid model API from a test or script.
