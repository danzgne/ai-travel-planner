# PA3 deployment checks

Deployment: https://ai-travel-planner-3655.onrender.com, commit `ba23665` (GitHub deployment status `success`, 2026-12-14). `GET /health` answers 200 and `GET /v2/trips` without a token answers 401. The built JS bundle contains no `sk-ant` string.

## Test accounts

These accounts are public test accounts by design. They exist only on this deployment and use `example.com` addresses.

| Account                           | Email                  | Password           | Cap (VND) |
| --------------------------------- | ---------------------- | ------------------ | --------- |
| Test 1 (group owner, plan author) | pa3-test-1@example.com | `Sk-1VB0-NJ_VfWFZ` | 300 000   |
| Test 2                            | pa3-test-2@example.com | `o2rOP94qdtmROWZO` | 250 000   |
| Test 3                            | pa3-test-3@example.com | `R4HpxnbS1eFthNjD` | 200 000   |
| Test 4                            | pa3-test-4@example.com | `hp95DzGFKtOZU0nA` | 250 000   |

Group "PA3 test group", total 800 000 VND. Each member set their own cap after accepting the invite link.

## Real planner run

Signed in as Test 1, the wizard ran against the real model for 2026-12-16 starting at Dinh Độc Lập. The agent proposed 10 places, the confirm step returned a 5-stop draft with no violations, and Save shared it with the group (plan `4631efcc-fb69-438e-97b4-68e65e7b11b7`, listed on the group page). The agent's per-place reasons came back in English; they come from the planner prompt.

## Directed saves

Starting from that saved plan, each case below PUTs a broken set of stops and then presses Save. Every broken save is refused, and the plan is restored afterwards.

```
plan 4631efcc-fb69-438e-97b4-68e65e7b11b7: revision 1, 5 stops, 0 violations before the checks
OK   closed: PUT 200 -> Save 422 plan-invalid [closed /stops/0]
OK   over-member-limit: PUT 200 -> Save 422 plan-invalid [no-item /stops/0, over-member-limit /spending/members/0]
OK   travel-time: PUT 200 -> Save 422 plan-invalid [travel-time /stops/1]
OK   unknown-place: PUT 200 -> Save 422 plan-invalid [unknown-place /stops/0/place]
OK   unknown-item: PUT 200 -> Save 422 plan-invalid [unknown-item /stops/0/items/0/item, no-item /stops/0]
OK   another member's cap: PUT 403 not-own-cap
restore: PUT 200, Save 200
```
