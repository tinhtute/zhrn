---
zhrn-plan: 1
lane: high-risk
base: 8797b0649da34c997ae4f69a398abf11ba88db14 rc=0
until: merged
roles: owner owner
phase: runner
a: goal 1 yes agent 8797b0649da34c997ae4f69a398abf11ba88db14 f834c9018c3b
p: runner 1 output,unit,integration,property	cd cli && bun test tests/unit/check	bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only check-formal	bash scripts/ci/test-zhrn-ts.sh --release	bash scripts/ci/test-behaviour-list.sh
v: runner 1 APPROVED full independent opus e9e2e5a5a90170a992e6707eeacd1b019b9527d5 30c2ec72dc31
close: e9e2e5a5a90170a992e6707eeacd1b019b9527d5
---
# proof-runner

## Goal
- outcome: `zhrn check proof` and `zhrn check formal` run their commands through one runner on Effect's process module instead of two hand-written copies, and behave as before.
- success_signal: the cases of rewrite 5 give the same output, exit code and leftover processes with the new runner and with the two it replaces.
- actors: agents that check a proof before they cite it; the guards and CI jobs that run a formal check through `zhrn check formal`.
- authority: `.monows/research/zhrn-autopilot-fde/prs/01c-packages.md` rewrite 5 on branch `feat/full-rewrite`, which names the package and the cases to keep; the owner, 2026-12-27, agreed to reuse draft #472 for it and that this PR merges once an independent reviewer approves and CI is green.
- assumptions:
  - about 21 ms more per `check proof` or `check formal` call is fine: the command it runs takes longer, and no latency limit covers these two.
- requirements:
  - R1: merged output in order, exit code, missing command, a child ended by a signal, a timeout that leaves no orphan, and a child that ignores SIGTERM and is killed after 3 s are as before; so are stdin, large output, an interrupt of zhrn and a job left in the background | acceptance: `cd cli && bun test tests/unit/check` | source: rewrite 5
  - R2: the outcome rules of `check formal` are unchanged | acceptance: `bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only check-formal` | source: rewrite 5
  - R3: `@effect/platform-bun` is pinned to exactly 4.2.2 and its licence ships in each release archive | acceptance: `bash scripts/ci/test-zhrn-ts.sh --release` | source: rewrite 5, runtime dependencies
- non-goals:
  - NG1: Effect in `zhrn plan`, or a change of how the guard runs proofs.
  - NG2: a change of a flag, an exit code or a printed line.
  - NG3: publishing a release.

## Phases and Verification
- approach: one function runs argv in its own process group and returns the exit code, the signal, whether it timed out and the output; the two commands keep their own argument parsing and wording. Rejected: Effect's own timeout and kill, because it would also end a job the command left in the background.
- at once: none; files: writer → all.
- agent time: general-purpose, p50 22 min over 7 runs.
- risks: a signal or timeout race behaves differently → each case runs against the two old runners too, read from git.
- recovery: revert the commit.
- phase_slug: `runner`
  - goal: R1, R2, R3 | depends_on: none
  - surfaces: `cli/src/check/child.ts`, `cli/src/check/proof.ts`, `cli/src/check/formal.ts`, `cli/package.json`, `cli/bun.lock`, `cli/NOTICE.md`, `cli/tests/**`, `.monows/research/tla-ts/README.md`, `.monows/research/zhrn-autopilot-fde/modules.md`, `CHANGELOG.md`, `.claude/skills/verify-zhrn/**`
  - escalate_when: one of the cases in R1 changes.
  - tasks:
    - T1 replace the two runners with one (owner: writer) — check: `cd cli && bun test tests/unit/check/child.test.ts` — stop_if: a process outlives a timeout
    - T2 let the verify-zhrn skill build from a read-only tree, open since #495 (owner: writer) — check: `bash .claude/skills/verify-zhrn/scripts/e2e.sh` — stop_if: it writes to the tree under test

## Log
- 2026-12-27T06:56:11Z — runner — decision — each case of child.test.ts runs against the two old runners read from git at 8797b064. Two cases of the draft were wrong, not the runner: as root in a container a killed child stays a zombie, and a shell whose stderr pipe is closed can die before its trap runs; both old runners showed the same.
- 2026-12-27T07:14:11Z — runner — decision — found by the writer through cli.ts: with -t 0, or after a timeout, a child that had closed its output left nothing to wait on, and zhrn exited 0 with no verdict; a held timer keeps it alive, and child.test.ts now runs cli.ts itself
- 2026-12-27T07:57:44Z — runner — decision — review at 2af3423b: check formal could reorder stdout and stderr and flip its outcome, so both verbs now merge the two in one shell pipe; a failed spawn is an error again, not a missing tool; kept as named differences: check formal runs a script without a shebang line and calls an empty command name a missing tool, both exit 3 before; no test holds the signal handlers before the spawn
- 2026-12-27T08:27:06Z — runner — decision — review at 328ef8be: an empty executable is a missing tool again, not a pass; named in the CHANGELOG: the shell drops variables whose name is no identifier from the environment of check formal, as it did for check proof; accepted: with PATH unset both verbs find no tool, a bad interpreter or a binary of another architecture prints the line of sh, exit 30
- 2026-12-27T08:43:26Z — runner — decision — #496 merged at 40002583, approved and green, before this plan was closed: the merge script did not wait for the closing commit; that commit was refused because the order test failed on a busy machine, where the old runner swaps the lines; the case now runs on the new runner alone, and a follow-up PR closes the plan

## Validation
- 2026-12-27T08:49:43Z — phase `runner` — verdict: APPROVED — mode: full
  - `cd cli && bun test tests/unit/check` — exit 0
  - `bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only check-formal` — exit 0
  - `bash scripts/ci/test-zhrn-ts.sh --release` — exit 0
  - `bash scripts/ci/test-behaviour-list.sh` — exit 0
  - proof_classes: output, unit, integration, property
  - judge: independent
  - judge_model: opus
  - judged_sha: e9e2e5a5a90170a992e6707eeacd1b019b9527d5
  - review: four rounds by an independent agent; #496 at 40002583 and the test fix at e9e2e5a5, each approved with CI 14 of 14 green
  - requirements: R1 to R3 met
  - rollback_point: 8797b0649da34c997ae4f69a398abf11ba88db14
