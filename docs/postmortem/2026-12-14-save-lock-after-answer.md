# Post-mortem: a refused Save answered before it freed its lock

Real event, not a rehearsal: a race in `POST /v2/plans/{planId}/save` that CI on `main` caught twice, on 14 and 15 December 2026, while the same code was live. Times are Ho Chi Minh City time (UTC+7); GitHub shows the same moments in UTC, 7 hours earlier.

## 1. Summary

When a Save was refused, the API sent the refusal first and freed the plan's save lock afterwards. A retry that arrived in between met the old lock and got `409 save-in-progress` although no save was running. The race was live for 19 h 33 min, turned `main` red twice, and was fixed 7 minutes after the second red run by freeing the lock before answering.

## 2. Impact

- **CI:** 2 of the 15 runs that tested this code failed on it, both on `main`, both after merging a change to documents only.
- **Deployment:** the code was live from 14 Dec 17:02:43 to 15 Dec 12:36:06. We cannot say whether a person met it: at that time the API kept no request log. The repository has no issue about it. The window for each retry was the time of one `UPDATE` in Postgres, so a person clicking twice was unlikely to hit it; a script or a fast client could.
- **Data:** none lost or wrong. The race could only refuse a Save that should have gone through, with a message to try again. It could not let a bad plan through: the validator runs inside the lock, and nothing is stored when a Save is refused. **No group ever saw a wrong schedule because of it.**

## 3. Timeline

| Time (+07)       | What happened                                                                                                                                                                              | Evidence                                                                                                                                                                                                                                                                   |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 14 Dec, 16:48:07 | Save v2 is committed. It frees the lock in a `finally` block, after the answer.                                                                                                            | commit [`74dcfdf`](https://github.com/danzgne/ai-travel-planner/commit/74dcfdf), `apps/api/src/plans-v2/save.ts`                                                                                                                                                           |
| 14 Dec, 17:01:39 | It is merged, with CI green on the pull request and on `main`, and is live at 17:02:43.                                                                                                    | [PR #28](https://github.com/danzgne/ai-travel-planner/pull/28), merge [`8b0d686`](https://github.com/danzgne/ai-travel-planner/commit/8b0d686), run [`49260484144`](https://github.com/danzgne/ai-travel-planner/actions/runs/49260484144), GitHub deployment `8531515068` |
| 14 Dec, 17:56:39 | **First sign, in another endpoint.** CI fails on a pull request: after a `503` at the confirmation, the proposal is still `confirming` instead of `open`. Same mechanism, same day's code. | run [`49270113877`](https://github.com/danzgne/ai-travel-planner/actions/runs/49270113877), `proposals.test.ts:473`                                                                                                                                                        |
| 14 Dec, 18:05:38 | The confirmation is fixed to release before it answers. The commit describes the race exactly. Save has the same shape and is not changed.                                                 | commit [`7d7d4b4`](https://github.com/danzgne/ai-travel-planner/commit/7d7d4b4), [PR #30](https://github.com/danzgne/ai-travel-planner/pull/30)                                                                                                                            |
| 14 Dec, 21:11:05 | **First failure of Save.** CI on `main` goes red after a merge that only adds a document: `expected 409 to be 200`, 1 failed, 433 passed.                                                  | run [`49305561550`](https://github.com/danzgne/ai-travel-planner/actions/runs/49305561550), `plans-save.test.ts:384`                                                                                                                                                       |
| 14 Dec, 21:16:17 | The next merge, also documents only, starts a run that passes. The red run is not followed up: no commit, pull request or AI-LOG entry mentions it.                                        | run [`49306747008`](https://github.com/danzgne/ai-travel-planner/actions/runs/49306747008); `git log` from `457da50` to `9928438`                                                                                                                                          |
| 15 Dec, 12:28:05 | CI on `main` goes red again after another documents-only merge: 2 failed, 466 passed. In the same second the host reports that commit as deployed.                                         | run [`49471145675`](https://github.com/danzgne/ai-travel-planner/actions/runs/49471145675), `plans-save.test.ts:384` and `:424`; GitHub deployment `8558170440`                                                                                                            |
| 15 Dec, 12:32:32 | A test that makes releasing the lock slow reproduces the `409` without Postgres.                                                                                                           | commit [`68cf26a`](https://github.com/danzgne/ai-travel-planner/commit/68cf26a)                                                                                                                                                                                            |
| 15 Dec, 12:33:22 | The fix: free the lock, then answer.                                                                                                                                                       | commit [`3d9bf1b`](https://github.com/danzgne/ai-travel-planner/commit/3d9bf1b)                                                                                                                                                                                            |
| 15 Dec, 12:35:28 | The fix is merged. It is live at 12:36:06, and `main` is green (470 passed).                                                                                                               | [PR #35](https://github.com/danzgne/ai-travel-planner/pull/35), run [`49472221975`](https://github.com/danzgne/ai-travel-planner/actions/runs/49472221975), GitHub deployment `8558301002`                                                                                 |

## 4. Detection

A contract test found it, not a person and not an alert. Two tests retry a Save right after a refused one, against a real Postgres in CI. The first red run came 4 h 9 min after the merge. We acted on it only at the second one, **15 h 17 min later**, because the first looked like a flaky test: the change was a document, and the next run was green.

**Would the alert from PA#5 catch it today? No.** It watches the time and success of agent runs, and a Save is not one. The logs would now show it to someone who looks: a `save.refused` line followed at once by an `http.request` line for the same `planId` with status `409`. On 14 December neither line existed.

## 5. Root cause

**The mechanism.** The handler took the lock, and every refusal was a `return sendProblem(...)` inside `try`, with the release in `finally`:

```ts
try {
  // ...
  return sendProblem(res, "validator-unavailable", "..."); // the client has its answer here
} finally {
  if (!finished) await store.abortSave(plan.id); // and the lock is freed here
}
```

`sendProblem` writes the response at once. `abortSave` is then an `UPDATE plans SET saving_since = NULL` that has to reach Postgres and come back. A client that retries during that time reaches `beginSave` while `saving_since` is still set, and gets `409 save-in-progress`. Whether the retry wins depends on timing only, which is why the same commit could pass and fail.

**Why the code had this shape.** The first version ([`5ffcaf0`](https://github.com/danzgne/ai-travel-planner/commit/5ffcaf0)) had the same `try` and `finally`, and was correct: its store was in memory and `unlock` was synchronous, so nothing could run between the answer and the release. Moving the store to Postgres turned the release into a wait, and the order began to matter. The structure was carried over; the assumption under it was not written anywhere.

**Why our tests let it through.** The memory store frees the lock too fast for the race, so half of the suite could never fail. The Postgres half could, but only sometimes: it passed on the pull request and on the merge.

**Why it lasted.** We had already found the same mechanism that afternoon, in the confirmation, and fixed it only where the test had failed. Nobody searched for other handlers that answer before a `finally`. Then the first red run of Save was taken for noise.

## 6. Fix

[PR #35](https://github.com/danzgne/ai-travel-planner/pull/35), commit [`3d9bf1b`](https://github.com/danzgne/ai-travel-planner/commit/3d9bf1b): the work under the lock now returns the answer to send instead of sending it. The handler frees the lock, then answers. Responses and rules are unchanged.

How we checked it:

- The new test makes `abortSave` take 100 ms on both stores, so it does not depend on luck. On the commit before the fix it fails with the same `expected 409 to be 200`; we ran that again on 24 December. With the fix it passes on memory and Postgres.
- Of the 23 CI runs completed between the fix and 24 December, 22 are green. The red one ([`49866809252`](https://github.com/danzgne/ai-travel-planner/actions/runs/49866809252)) failed on the agent eval; its `test` job passed.
- We rejected retrying inside the tests: it would have made CI green and left the race for users.

## 7. Follow-up

| Action                                                                                                                      | Changes detection | Owner             | Status                                                                                                                                           |
| --------------------------------------------------------------------------------------------------------------------------- | ----------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| A test that slows the release down, so the wrong order fails every time and on both stores                                  | yes               | Nguyễn Hoàng Đăng | done, [`68cf26a`](https://github.com/danzgne/ai-travel-planner/commit/68cf26a)                                                                   |
| Log every request with its route, status and plan id, and every refused Save, so that next time we can say who was affected | yes               | Nguyễn Hoàng Đăng | done, [`1af747a`](https://github.com/danzgne/ai-travel-planner/commit/1af747a) in [PR #44](https://github.com/danzgne/ai-travel-planner/pull/44) |
| Look for other handlers that answer before a `finally`                                                                      | no                | Nguyễn Hoàng Đăng | done 24 December: two handlers use one, Save and the confirmation, and both release before they answer                                           |
| Deploy only commits whose checks passed. Both red commits went live within a minute of their red run                        | no                | Nguyễn Hoàng Đăng | open: Render has the setting (`autoDeployTrigger: checksPass`); we did not change how we deploy on the day of the hand-in                        |
| Send a message to the team when CI on `main` is red, so a red run is not hidden by the next green one                       | yes               | Nguyễn Hoàng Đăng | open                                                                                                                                             |
