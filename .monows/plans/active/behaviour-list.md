---
zhrn-plan: 1
lane: high-risk
base: c06c047033dbd905b2dca7a28e037e1fd01d5332 rc=127
phase: list
p: list 1 output,unit,integration	cd cli && bun tests/replay/plan-history.ts && bun tests/replay/plan-history.ts --self-test	cd cli && bun tests/replay/commands.ts	cd cli && bun tests/replay/commands.ts --self-test	bash scripts/ci/test-behaviour-list.sh	bash scripts/ci/test-behaviour-list.sh --frozen-selftest	bash scripts/ci/test-behaviour-list.sh --size-selftest	cd cli && bun run typecheck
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
  status: planned
  - goal: R1 to R6 | depends_on: none
  - surfaces: `cli/tests/replay/plan-history.ts`, `cli/tests/replay/plan-history.expected.tsv`, `cli/tests/replay/commands.ts`, `cli/tests/replay/commands.expected.json`, `scripts/ci/test-behaviour-list.sh`, `.monows/research/zhrn-autopilot-fde/modules.md`, `.github/workflows/cli-ci.yml`, `AGENTS.md` (§ Gate Commands) | avoided: `cli/src/**`, existing tests, other workflows
  - escalate_when: a listed behaviour differs between the baseline and master.
  - wave 1:
    - T1 replays, module table and its check (owner: engineer) — output: the first six files above — check: the phase check — stop_if: a requirement needs a change in `cli/src`
    - T2 CI step and gate-command lines (owner: engineer) — output: the last two files above — check: the step's commands pass locally — stop_if: the step needs more than 4 minutes
  - phase check: `cd cli && bun tests/replay/plan-history.ts && bun tests/replay/plan-history.ts --self-test` `cd cli && bun tests/replay/commands.ts` `cd cli && bun tests/replay/commands.ts --self-test` `bash scripts/ci/test-behaviour-list.sh` `bash scripts/ci/test-behaviour-list.sh --frozen-selftest` `bash scripts/ci/test-behaviour-list.sh --size-selftest` `cd cli && bun run typecheck`

## Log

## Validation

## Current State and Next Action
- active_phase: list
- lifecycle_status: active
- blockers: none
- open_items: none
- exact_next_action: independent review of the final head, then `zhrn plan gate list`
