# Check spend: where harness time and tokens go

## Intent

Cut the check time that adds nothing, so the check stage of the SDLC runs about 10x faster, and make each check run about 10x more useful: every run ends in a verdict, and the rules a run applies come from the project, not from the agent's guess.

Measured 2026-12-11 from local Claude Code transcripts: 32 sessions (this repository under its current and former name, plus one other repository that uses the harness). The data covers 53.2h of main-thread wall time, 25.3h of sub-agent time, 1.83B context tokens and 21.0M output tokens. Time counts only gaps under 10 minutes between transcript entries. Tokens are `input + cache_read + cache_creation` (context) and `output_tokens`.

## Findings

1. **Intent shaping and execution take the time; tests and CI do not.** wayfinder, grill and brainstorm take 31% of time and 30% of tokens. work and check (run through poteto/mono) take 40% of time and 39% of tokens. Tests, CI waits, git and `gh` together take about 3% of main-thread time during execution.
2. **The lead waits on its swarm.** During work, swarm and ship, the main thread spends 34% of its time thinking and writing, and 22% in `Poll` waiting for sub-agents.
3. **Check costs almost as much as implementation and finds little.** Real shipping checks: 94 runs taking 11.0h, of which about 30% reported a finding, about 38% came back clean and about 32% ended with no parseable verdict.
4. **226 of 320 check-type sub-agent runs were the risk-judge eval** (`Risk judge planted P#`, 2026-11-30 to 2026-12-01). That eval was later deleted, so the counts below exclude it.

## Phase breakdown (all sessions)

| # | Step (skill) | % time | % tokens |
|---|---|---|---|
| 1 | `recall` / session pickup | 6.8 | 7.0 |
| 2 | `wayfinder` → `grill` → `brainstorm lock` | 30.8 | 30.2 |
| 3 | `to-plan` (high-risk only) | 1.2 | 1.5 |
| 4–5 | `work full` + `check` (via poteto/mono) | 39.5 | 39.1 |
| 6 | `handoff` / `git` / ship | 2.0 | 1.9 |
| – | other (watzup, retro, tldr, no skill) | ~19.7 | ~20.3 |

Rows 4 and 5 can't be separated per skill, because those skills are invoked from inside REPL/poteto. The tables below split them by sub-agent instead.

## Execution phase (work → swarm → ship)

Main thread, 24.6h:

| Activity | % |
|---|---|
| Owner idle or reading between turns | 38.5 |
| Lead thinking and writing (briefs, integration, plan bookkeeping) | 34.4 |
| Waiting on sub-agents (`Poll`) | 21.9 |
| Waiting on an owner answer (`AskUserQuestion`) | 2.0 |
| git, CI wait, `gh`, tests | ~2.8 |

Sub-agents, 12.8h:

| Kind | % time | % tokens |
|---|---|---|
| Implement (engineer/worker) | 50.2 | 58.7 |
| Verify / judge | 42.9 | 32.5 |
| Fix round after review | 6.6 | 8.3 |

## Real shipping checks (94 runs, eval excluded)

| Check kind | Runs | % check time | Median | Turns | Findings / clean / no verdict |
|---|---|---|---|---|---|
| Verify PR / review | 47 | 66.8 | 7.5 min | 40 | 17 / 23 / 7 |
| Risk judge (ship land step) | 30 | 13.8 | 2.8 min | 25 | 4 / 8 / 18 |
| Wave / task review | 9 | 9.7 | 7.3 min | 51 | 5 / 3 / 1 |
| Final / independent judge | 8 | 9.7 | 8.6 min | 44 | 2 / 2 / 4 |

Why check is slow but finds little:

- **The verifier re-explores the repository.** Its brief is about 2.9k chars at the median, the context grows from 18k to 118k tokens over about 40 turns, and tools account for only 2h of 12h of check time (tests and CI about 0.2h). Most of the time goes to reading and reasoning.
- **One diff gets 3–4 LLM passes:** wave review, PR verify, final judge and risk judge.
- **About 32% of runs end without a parseable verdict.** Risk judges are the worst, at 18 of 30.
- **75% of runs use opus** (71 of 94), including mechanical risk judging.
- **The risk judge always starts an LLM.** `skills/stages/check/references/check-risk.md` § Checks says any `risk-facts.sh` hit (now `zstack-cli check risk`) already means needs-review, yet § Judge always starts a fresh LLM sub-agent.

## Waste in the baseline

Of 94 runs and 11.0h, the runs below added little or nothing:

| Waste | Runs | Time | Why it is waste |
|---|---|---|---|
| No parseable verdict | 30 (32%) | not split out | the run cost time and decided nothing |
| Risk judge | 30 | about 1.5h | a script hit had already decided needs-review; 4 findings in 30 runs |
| Wave review + final judge on the same diff | 17 | about 2.1h | extra LLM passes on a diff the PR verify also reads |
| Verifier reading and reasoning, not running tools | – | about 10h of 12h sub-agent check time | the verifier re-explores the repository instead of judging the diff |
| Plans on the high-risk lane | 5 of 5 | – | always-review paths raised the lane, so every plan paid for `full` mode |

Only 28 of 94 runs (30%) reported a finding. Whether those findings were right was not measured, so this report gives no false-positive rate.

## Proposals and status

Follow-up research on reaching 10x: [`research/README.md`](research/README.md). Status as of zstack-cli 0.45.1 (PR #420, plan `check-stage-precision`), 2026-12-14.

| Change | Expected effect | Status |
|---|---|---|
| A. When the risk facts (`zstack-cli check risk`, formerly `risk-facts.sh`) have a hit, return needs-review without an LLM judge | removes most risk-judge runs; a script run instead of about 3 min | done: `zstack-cli check risk` emits `hits`; any hit is needs-review with no judge |
| B. Bookkeeping-only PRs (`docs(plan)`, 22% of commits in the last 30 days) get deterministic gates only | removes a class of reviews | not done |
| C. One review per PR; wave review and final judge only on high-risk | −30–50% of runs | partial: one verdict per head SHA is reused across passes (patch-id); the extra independent `check full` runs only on high-risk |
| D. Brief = diff + acceptance output + verdict JSON schema; about 10 turns at most; no repository exploration | from 7.5 to about 1–2 min per run; fewer runs without a verdict | partial: the verifier reads only the diff and the brief's files, writes its report by `maxTurns` − 8, and ends with a verdict block and `judged_sha`; still opus, `effort: high`, `maxTurns: 30` |
| E. sonnet/haiku for verify and risk; opus only for the final high-risk judge | far fewer opus runs | not done |
| F. Run checks in the background while the next wave works | less lead time in `Poll` | not done |

Rough estimate: from 94 runs / 11h to about 20–25 runs / about 1h, roughly 10x. Getting close to 100x needs the deterministic gates (pre-commit proof re-execution, CI, `zstack-cli check risk`) to be the default check, with an LLM only on high-risk. A and D are the cheapest to measure first: track check minutes per PR over the next 10 PRs.

## Status after zstack-cli 0.45

- The always-review list now covers the check stage's own rules (`skills/stages/check/**`, `models.json`, `agents/**`). A new `High-risk paths:` key is the only list that raises a plan's lane, and review-exempt paths never raise it.
- The eight check, git and PR scripts are now `zstack-cli check|git|pr` and `zstack-cli plan baseline` subcommands, with one shared path-list parser.
- Evidence: `zstack-cli check risk` matches all 30 real-history goldens (`cd cli && bun tests/replay/risk-history.ts`, 1.9s in all); the check, paths and plan-guard tests pass (273 tests).
- Not yet measured: check minutes and runs per PR after the change. Rerun these scripts after about 10 PRs and compare with the 94 runs / 11.0h baseline.

## Caveats

- Skill attribution is sticky: time belongs to the last skill invoked until the next one. Sub-agents are attributed to the parent's skill at their first timestamp.
- Check kind and verdict come from regexes over each sub-agent's description and final message, so they are approximate.
- "Owner idle" includes time spent reading replies.

## Reproduce

```bash
cd evals/check-spend
export CLAUDE_PROJECT_DIRS=<dir>,<dir>   # transcript directory names under ~/.claude/projects
python3 -I spend.py   # per-skill time and tokens, main thread and sub-agents
python3 -I exec.py    # execution phase: main-thread activity, sub-agent kinds
python3 -I verif.py   # check-agent tool time
python3 -I eff.py     # check verdict yield, per-run cost, burst sizes; writes checks.json
```
