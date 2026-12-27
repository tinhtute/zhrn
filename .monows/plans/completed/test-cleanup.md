---
zhrn-plan: 1
lane: high-risk
base: 3e7d0e50087b9cedea8b5b9e994fc099bb7d7fd8 rc=0
until: merged
roles: owner owner
phase: cleanup
a: goal 1 yes agent 3e7d0e50087b9cedea8b5b9e994fc099bb7d7fd8 73da702e0f40
p: cleanup 1 output,unit,integration	bash scripts/ci/measure-tests.sh --self-test	bash scripts/ci/measure-tests.sh --covered	bash scripts/ci/test-behaviour-list.sh	bash scripts/ci/test-lint-tools.sh	bash scripts/ci/test-plan-guard.sh	bash scripts/ci/test-plan-guard.sh --range
v: cleanup 1 APPROVED full independent opus 251577f0e02a646ce3b8b27b51fefe07443ede51 6bb0fb1febc2
close: 251577f0e02a646ce3b8b27b51fefe07443ede51
---
# test-cleanup

## Goal
- outcome: shell cases that only repeat a unit test are gone, each with a proof that another test catches the same breaks, and CI lints the code, the shell scripts and the workflows.
- success_signal: every break of `cli/src/plan` and `cli/src/paths` that a deleted case caught is planted again and caught by the test the record names; the behaviour list passes unchanged.
- actors: the owner, who asked for step 3c; the writer; an independent verifier.
- authority: the owner, 2026-12-26: "Làm tiếp plan viết lại zhrn: bước 3c (dọn test) rồi bước 8", and "Cho merge cả 4" for the merge once an independent reviewer approves and CI is green.
- assumptions:
  - the measurement plants breaks in `if`, `&&`, `||`, `===` and `!==`; a break of another kind is not shown, so a case is deleted only when a unit test with the same subject is there to read beside it.
  - a break that loops forever stops every suite that loads the file; the record names it and does not plant it.
  - the record holds for the commit that deletes the tests; it is a local check afterwards.
- requirements:
  - R1: a script plants one break at a time in a scratch copy and records which unit tests and shell suites fail | acceptance: `bash scripts/ci/measure-tests.sh --self-test` | source: prs/01b-03c, PR 3c R1
  - R2: every deleted test names the test that still catches the same breaks | acceptance: `bash scripts/ci/measure-tests.sh --covered` | source: PR 3c R2
  - R3: the behaviour list of 1b is unchanged and passes | acceptance: `bash scripts/ci/test-behaviour-list.sh` | source: PR 3c R3
  - R4: CI runs knip, shellcheck and actionlint, each at a pinned version, clean here and failing on one planted problem per tool | acceptance: `bash scripts/ci/test-lint-tools.sh` | source: PR 3c R4
- non-goals:
  - NG1: product code; the two unused exports knip found in `cli/src` are listed, not deleted.
  - NG2: a case cited by `scripts/ci/plan-invariants.tsv`.
  - NG3: `cli/src/plan` changes of PR 486.

## Phases and Verification
- approach: measure the shell cases that share their subject with a unit test, delete those another test covers. Rejected: deleting every test that catches no planted break, because a break nobody planted proves nothing.
- risks: a deleted case was the only one to go through the built CLI → one refused and one accepted case of each subject stays in the shell suites.
- recovery: revert the commit; the cases come back.
- phase_slug: `cleanup`
  - goal: R1, R2, R3, R4 | depends_on: none
  - surfaces: `scripts/ci/**`, `cli/tests/replay/**`, one assertion of `cli/tests/unit/plan/guard.test.ts`, `cli/package.json`, `cli/bun.lock`, `cli/knip.jsonc`, `.github/workflows/cli-ci.yml`, `AGENTS.md`, `modules.md`, `CHANGELOG.md`, the scripts whose `| grep -q` shellcheck refuses | avoided: `cli/src/**`, `.monows/plans/completed/`
  - escalate_when: a deleted case turns out to be the only one that catches a break.
  - tasks:
    - T1 the measurement and its record (owner: writer) — check: `bash scripts/ci/measure-tests.sh --covered` — stop_if: a break has no other test
    - T2 the three lint tools (owner: writer) — check: `bash scripts/ci/test-lint-tools.sh` — stop_if: a tool needs a change in `cli/src`

## Log
- 2026-12-26T13:02:14Z — cleanup — decision — 68 repeated shell cases go; 741 breaks they caught in the modules measured so far are each caught by another test. One was not: a unit assertion was too loose (no R8 in it) and is tightened. Left alone: two unused exports, moveLegacyRegistry and MERGE_DRIVER_NAME.
- 2026-12-26T14:10:23Z — cleanup — decision — The record holds 775 breaks, not 741: the last modules were measured after that line. Nine breaks are named in it and not planted (five loop forever, four remove zhrn plan guard itself). The nested run of test-guards.sh skips FIXTURE-ENV, which the outer run does. After review the formal pilot runs in full there again.
- 2026-12-26T14:27:12Z — cleanup — decision — Four of the nine are rows now: unit/cli.test.ts catches a CLI without zhrn plan guard, as the 26 deleted SELF-GRANT cases did. 779 breaks are planted, five are not because they loop forever.
- 2026-12-27T00:43:54Z — cleanup — decision — absorb: guard scripts/ci/test-lint-tools.sh

## Validation
- 2026-12-27T00:43:54Z — phase `cleanup` — verdict: APPROVED — mode: full
  - `bash scripts/ci/measure-tests.sh --self-test` — exit 0
  - `bash scripts/ci/measure-tests.sh --covered` — exit 0
  - `bash scripts/ci/test-behaviour-list.sh` — exit 0
  - `bash scripts/ci/test-lint-tools.sh` — exit 0
  - `bash scripts/ci/test-plan-guard.sh` — exit 0
  - `bash scripts/ci/test-plan-guard.sh --range` — exit 0
  - scope: on target — `scripts/ci`, `cli/tests/replay`, one assertion of `guard.test.ts`, the lint job, the records
  - proof_classes: output, unit, integration
  - judge: independent
  - judge_model: opus
  - judged_sha: 251577f0e02a646ce3b8b27b51fefe07443ede51
  - requirements: R1 to R4 met
  - rollback_point: ac33663bb64710763e0bc47824d7fe45d74a40c8
