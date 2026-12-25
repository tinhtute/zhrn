---
zhrn-plan: 1
lane: high-risk
base: c06c047033dbd905b2dca7a28e037e1fd01d5332 rc=127
phase: list
p: list 1 output,unit,integration	cd cli && bun tests/replay/plan-history.ts && bun tests/replay/plan-history.ts --self-test	cd cli && bun tests/replay/commands.ts	cd cli && bun tests/replay/commands.ts --self-test	bash scripts/ci/test-behaviour-list.sh	bash scripts/ci/test-behaviour-list.sh --frozen-selftest	bash scripts/ci/test-behaviour-list.sh --size-selftest	cd cli && bun run typecheck
v: list 1 APPROVED full independent opus 9db33528d22a0ad3cfcb35f4568174ab6072b5f9 c9855e5f9eaf
---
---
status: active
lane: high-risk
---
# Behaviour list: what the rewrite must keep, as commands that fail on a broken copy

## Goal
- outcome: the behaviours the rewrite must keep are commands that pass on today's code and fail on a broken copy, and every module has a verdict of keep, delete or rewrite.
- success_signal: every command below exits 0 on the branch, and each self-test shows a refused case.
- actors: writers of the rewrite PRs, their verifiers, the owner.
- authority: the owner-accepted zhrn autopilot spec, PR 1b; baseline `c06c047033dbd905b2dca7a28e037e1fd01d5332`; the owner accepted the 11,094-line ceiling.
- requirements:
  - R1: every past plan commit and plan file gives the same answer as the pinned baseline, and the corpus counts (415 commits, 386 plan files) are recounted and asserted. 386 is the number of distinct `.md` blobs directly in `.monows/plans/active/` and `.monows/plans/completed/`, measured with `git rev-list --objects` at the baseline; the spec's 421 cannot be reproduced | acceptance: `cd cli && bun tests/replay/plan-history.ts && bun tests/replay/plan-history.ts --self-test` | source: spec PR 1b
  - R2: every `zhrn` command has recorded cases for success, refusal and usage error where it can give one; a command without a case fails | acceptance: `cd cli && bun tests/replay/commands.ts` | source: spec PR 1b
  - R3: a changed message and a changed exit code are caught in a scratch copy | acceptance: `cd cli && bun tests/replay/commands.ts --self-test` | source: spec PR 1b
  - R4: every file in `cli/src` and `scripts` has one row in `modules.md` with behaviours, a check and a verdict; a file without a row or a row without a check fails | acceptance: `bash scripts/ci/test-behaviour-list.sh` | source: spec PR 1b
  - R5: a diff that changes `cli/src` and a recorded answer is refused unless a new allowed-difference row gives the reason | acceptance: `bash scripts/ci/test-behaviour-list.sh --frozen-selftest` | source: spec PR 1b
  - R6: `cli/src` over 11,094 lines fails unless the overrun is listed with its reason and the PR that pays it back | acceptance: `bash scripts/ci/test-behaviour-list.sh --size-selftest` | source: spec PR 1b
- non-goals:
  - NG1: changing any behaviour of `zhrn`.
  - NG2: deleting or rewriting a module.
  - NG3: recording the text of `zhrn runtime detect`, which depends on the terminal; its exit code is recorded.

## Phases and Verification
- approach: one phase. The plan corpus is replayed against a build of the baseline commit, so no answer is copied by hand; the other commands compare with answers recorded on this branch; the three that differ from the baseline are listed in `modules.md`, Allowed differences. Rejected: recording the plan corpus as files (large, and it hides which commit an answer came from).
- risks: the check cannot tell whether a PR that adds an allowed difference also restructures code → the reviewer judges it. A behaviour nobody lists can still be lost. Past commits hold few refusals → block rules the corpus never breaks rest on `scripts/ci/test-plan-invariants.sh` and the unit tests. The comparer in `cli/tests/replay/commands.ts` and new rows in `cli/tests/replay/plan-history.expected.tsv` are not frozen: a rewrite PR could loosen the one or add to the other and stay green → a reviewer must read any rewrite PR that edits either file.
- seams: existing: the `zhrn` command line, `cli/tests/replay/risk-history.ts`, `scripts/ci/plan-invariants.tsv`. New: none.
- constraints: no edit to `cli/src` or an existing test; full Git history is needed for the replay. CI runs every command of the phase check but the typecheck, which `build-test` runs, and not `--all`: its plan rules take over 6 minutes.
- recovery: the branch adds files, one CI step and gate-command lines; revert its commits.
- phase_slug: `list`
  status: done
  - goal: R1 to R6 | depends_on: none
  - surfaces: `cli/tests/replay/plan-history.ts`, `cli/tests/replay/plan-history.expected.tsv`, `cli/tests/replay/commands.ts`, `cli/tests/replay/commands.expected.json`, `scripts/ci/test-behaviour-list.sh`, `.monows/research/zhrn-autopilot-fde/modules.md`, `.github/workflows/cli-ci.yml`, `AGENTS.md` (§ Gate Commands) | avoided: `cli/src/**`, existing tests, other workflows
  - escalate_when: a listed behaviour differs between the baseline and master.
  - wave 1:
    - T1 replays, module table and its check (owner: engineer) — output: the first six files above — check: the phase check — stop_if: a requirement needs a change in `cli/src`
    - T2 CI step and gate-command lines (owner: engineer) — output: the last two files above — check: the step's commands pass locally — stop_if: the step needs more than 4 minutes
  - phase check: `cd cli && bun tests/replay/plan-history.ts && bun tests/replay/plan-history.ts --self-test` `cd cli && bun tests/replay/commands.ts` `cd cli && bun tests/replay/commands.ts --self-test` `bash scripts/ci/test-behaviour-list.sh` `bash scripts/ci/test-behaviour-list.sh --frozen-selftest` `bash scripts/ci/test-behaviour-list.sh --size-selftest` `cd cli && bun run typecheck`

## Log
- 2026-12-25T14:02:09Z — list — decision — coordinator brief: .github/workflows/cli-ci.yml and AGENTS.md may change on this branch, for the CI step and its gate-command line; other workflows stay avoided
- 2026-12-25T14:02:09Z — list/T1 — done — result: moved onto #455 and #464, 33 commands and 132 cases, 0 problems; against a build of c06c0470 only top-help, top-none and top-unknown differ, each with an Allowed differences row (#455); plan replay 0 differences; size overrun 72 = 11166 - 11094 lines; source: commands.ts --src on the unpacked baseline
- 2026-12-25T14:02:09Z — list/T1 — done — result: the plan replay passes full parent ids, so it takes 40 s instead of 193 s and its self-test 44 s instead of 290 s, with the same answers; the self-test was over its 240 s budget on 4 Linux cores
- 2026-12-25T14:02:09Z — list/T1 — done — result: seven mutations of d06f18e2 in a scratch clone, all refused: a changed message (check worktree), a changed exit code (pr state usage), the policy.ts row dropped, a case and its answer removed beside a source change, one line over the size, a message changed and re-recorded without a row, and a guard that lets a Validation entry go (5 plan commits differ)
- 2026-12-25T14:02:10Z — list/T2 — done — result: step Behaviour list of the rewrite in job plan-guard-range, run as written in a scratch clone: rc=0 in 91 s; it compares with the PR base branch; --all stays local (689 s before the replay fix; its plan rules alone take over 6 minutes)
- 2026-12-25T14:23:08Z — list — decision — review of 0b9c2be5, replays: plan-guard-failing-proof sets origin/main, so the proof runs (a guard that accepts a failing proof: 0 problems before, 1 now); 11 of the 415 commits run again with the base written sha^1, the form the git fallback of gitread.ts serves (broken fallback: 0 differences before, 7 now; replay 48 s, self-test 53 s); GIT_CEILING_DIRECTORIES keeps every case out of a checkout around TMPDIR (16 problems and an edited AGENTS.md in a scratch clone before, 0 now)
- 2026-12-25T14:23:08Z — list — decision — review of 0b9c2be5, frozen check: an empty --base is a usage error (exit 2), a base without recorded command answers prints a warning, a key recorded twice is refused, and text after a closing brace no longer escapes the reader; AGENTS.md names --base for a stacked branch; the size row says policy.ts is kept, so the PR that pays it back deletes the row; each case was accepted by the old script in a scratch clone and has a self-test

## Validation
- 2026-12-25T14:33:04Z — phase `list` — verdict: APPROVED — mode: full
  - `cd cli && bun tests/replay/plan-history.ts && bun tests/replay/plan-history.ts --self-test` — exit 0
  - `cd cli && bun tests/replay/commands.ts` — exit 0
  - `cd cli && bun tests/replay/commands.ts --self-test` — exit 0
  - `bash scripts/ci/test-behaviour-list.sh` — exit 0
  - `bash scripts/ci/test-behaviour-list.sh --frozen-selftest` — exit 0
  - `bash scripts/ci/test-behaviour-list.sh --size-selftest` — exit 0
  - `cd cli && bun run typecheck` — exit 0
  - scope: on target — the replays, the module table, their check and its CI step; no edit in cli/src
  - proof_classes: output, unit, integration
  - requirements: R1 to R6 met
  - rollback_point: 2e762d52
  - requests: F7 minor scripts/ci/test-behaviour-list.sh:128 no warning when the base is HEAD (local run on master only) | F8 minor scripts/ci/test-behaviour-list.sh:97 the line reader misses hand-formatted JSON that --record never writes
  - proof_gaps: macOS and --all not run after the last change; judge independence is declared, not proven
  - judge: independent
  - judge_model: opus
  - judged_sha: 9db33528d22a0ad3cfcb35f4568174ab6072b5f9

## Current State and Next Action
- active_phase: list
- lifecycle_status: in-progress
- blockers: none
- open_items: close the plan
- exact_next_action: zhrn plan close --plan behaviour-list
