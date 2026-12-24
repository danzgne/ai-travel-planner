# PA#5: final build and operations

Team: Nguyễn Hoàng Đăng (`23127166`), Tô Minh Thắng (`23127260`), Lê Minh Đức (`23127351`).

- **Site:** <https://ai-travel-planner-3655.onrender.com> (HTTPS, Render free instance and Neon Postgres). An uptime monitor calls `/health` every 5 minutes to keep the free instance awake; if it does sleep, the first request can take up to a minute.
- **Version:** <https://ai-travel-planner-3655.onrender.com/version> answers `{ commit, startedAt }`, and the footer of every page shows the same commit. Compare it with `git rev-parse pa5^{commit}`.
- **Accounts for each role:** in `ACCESS.md`, in the zip and not in the repository.
- **Walkthrough recording:** in this [Google Drive folder](https://drive.google.com/drive/folders/1Gydx--StD97QoRKHi5248AV3O4RFhzGO?usp=sharing), made after the tag `pa5`
- **Agent against manual mode:** [`docs/manual-vs-agent.md`](docs/manual-vs-agent.md)
- **Post-mortem:** [`docs/postmortem/2026-12-14-save-lock-after-answer.md`](docs/postmortem/2026-12-14-save-lock-after-answer.md)

## 1. Deployment

**How it is made.** Render builds the service from [`render.yaml`](render.yaml): `npm ci && npm run build`, then `npm start --workspace @ai-travel-planner/api`. A merge to `main` starts a deploy, and a merge needs the required checks to be green on its pull request. To deploy a given commit by hand: Render dashboard, the service, **Manual Deploy**, **Deploy a specific commit**. The database schema is applied at start from `apps/api/src/store/schema.sql`; it only adds tables and columns.

**Where the configuration lives.**

| Environment | Configuration                                                                                                                                               |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Production  | The service's **Environment** page on Render: `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `DATABASE_URL`, `ALERT_WEBHOOK_URL`, `MODEL_SPEND_CAP_USD` (optional) |
| CI          | GitHub Actions: the secret `ANTHROPIC_API_KEY` for the eval, the variable `DEPLOY_URL` for the ping; the Postgres for tests is started by the job           |
| Local       | `.env`, git-ignored, from [`.env.example`](.env.example). With no `DATABASE_URL` the API keeps everything in memory                                         |

**How to go back to the previous release.** Render dashboard, the service, **Deploys**, choose the last good deploy, **Rollback**. It starts the build Render kept, so there is no new build. A rollback from the dashboard also turns automatic deploys off, so the next merge does not bring the bad release back; turn them on again under **Settings** after the fix. The free plan keeps the two most recent previous deploys; for an older one, deploy its commit by hand as above. The database needs no step back: PA#5 only adds tables and columns, and the tests of the previous release (`b0db5af`) pass on the new schema. Check `/version` afterwards.

## 2. The scope

We built all ten parts of section 4 of the brief. We use no cut by the product owners.

| Part                  | Where                                                                                                                                                             |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Places             | Search at `/`, then a place: description, photos, map, menu with prices                                                                                           |
| 2. Accounts           | Sign up, sign in, **Hồ sơ** for interests                                                                                                                         |
| 3. Your places        | On a place: **Muốn đi**, **Check-in tại đây**, and a review, refused before a check-in. **Của tôi** (`/me`) has the want-to-go list and the map of visits         |
| 4. Groups             | **Nhóm**: invite link, group total, a cap for each member                                                                                                         |
| 5. Weather, holidays  | The live Open-Meteo forecast decides the rain rule. The form names a public holiday of 2027, and the agent ranks places whose hours may change on it last         |
| 6. Both modes         | **Lập lịch trình**: ask the agent, or **Tự lập lịch** and drag places into the days. Same data, same validator, same Save                                         |
| 7. Editing together   | After the first Save, the author turns on editing for the group. Two edits of the same version: the second person sees both and chooses; nothing is lost silently |
| 8. Report a problem   | On a stop: **Báo điểm dừng có vấn đề**. The report is listed under **Của tôi**, tab **Báo cáo**, and in the log of the run that chose the stop                    |
| 9. Posts              | **Bảng tin**: moments, likes, comments. A promotion from a business account waits for an admin under **Quản trị**                                                 |
| 10. Travel companions | **Bạn đồng hành**: opt in, a match score from the model (interests only), block, report                                                                           |

## 3. Logs, traces and metrics

Sign in with the observer account (read-only) or the admin account of `ACCESS.md` and open <https://ai-travel-planner-3655.onrender.com/ops>. We built these pages on our own log lines, so the trace and the dashboard cannot disagree with the logs. What each line holds is in [`docs/contract/observability.md`](docs/contract/observability.md).

- **All lines of a run by one id:** tab with the logs (`/ops?tab=logs`), paste the run id. The run id is in the address of the run's log page and in the runs list.
- **Trace:** the runs list (`/ops?tab=runs`), choose a run: each tool call with its duration and whether its structure was correct, each model call with its model, tokens and cost, each repair round, and the backend's own validator run.
- **Dashboard** (`/ops`): plans per hour, plan time p50 and p90, share of well-formed tool calls, repair rounds, violations blocked, runs stopped by a limit, model errors and timeouts, and the month's model spend against the cap.
- **Planning times of both modes** (`/ops?tab=sessions`), from opening the request to Save.

No line holds a key, a name, an email or a prompt; tests check it (`apps/api/test/obs`, `apps/api/test/contract/observability.test.ts`).

## 4. The service level objective and its alert

**90% of agent runs return a plan within 60 seconds of agent time, over 7 rolling days.** A run that fails or takes longer counts as bad.

The alert watches the last hour, so it fires while people are still affected: when fewer than 90% of that hour's runs were good, it posts once to the team's Discord channel, and once more when the share is back. It is checked after every run and every 5 minutes. Its history is at `/ops?tab=alerts` and in the logs (`alert.fired`, `alert.resolved`).

It has fired, in a drill we ran on purpose: on 24 December 2026 we set `ANTHROPIC_MODEL` to a model that does not exist and asked for one plan. The run failed and the alert fired at 14:48:40 (+07), 07:48:40 UTC: 0 of 1 runs in the last hour were good. The message reached Discord in the same minute. The alert id is `49763388-5009-46df-a061-30d0b825149e`; search it under `/ops?tab=logs`. We put the right model back, and the alert resolved by itself at 15:52:01 (+07), 08:52:01 UTC, once the failed run was more than an hour old: 5 of 5 runs were good. At 17:45 that day the objective was met, with 12 of 13 runs good (92.3%); the bad one is the drill.

## 5. The model

Production runs Anthropic `claude-haiku-5-5`, called only from the backend. One plan costs about **$0.0010**, read from the dashboard on 24 December 2026 after the ten requests of the comparison: 12 plans for $0.0122, one model call each. The cheapest of the ten cost $0.0004 and the dearest $0.0015. The month's spend is on the dashboard; the hard stop is the spend limit on the model account.
