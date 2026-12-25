---
zhrn-plan: 1
lane: high-risk
base: c06c047033dbd905b2dca7a28e037e1fd01d5332 rc=1
phase: record
p: record 1 output,unit,integration	cd cli && test -f tests/unit/plan/policy.test.ts && bun run typecheck && bun test tests/unit/plan/policy.test.ts tests/unit/plan/guard.test.ts	bash scripts/ci/test-plan-guard.sh	bash scripts/ci/test-plan-guard.sh --range	bash scripts/ci/test-formal-pilot.sh --check-report
v: record 1 APPROVED full independent opus 60995e4f57858d85d68b1c129ed44e90d8247b9c d46fb9569543
close: a3843a9ba0d49d303f00c2f3495982610a541f9c
---
---
status: completed
lane: high-risk
---
# Policy record: the formal-check policy file, version 2

## Goal
- outcome: `.monows/proof-policy.json` has its final shape, version 2 with one entry per code domain, and the plan guard enforces each matching domain's own check commands.
- success_signal: a gate on a path a domain covers is refused until the proof set holds that domain's exact check commands, and a version 1 file is refused with the edit that converts it.
- actors: agents that gate plans in a repository with a policy file; the owner, who approves a weakened entry.
- authority: the zhrn autopilot rewrite spec, PR 4, requirements R1 and R2, "THE RECORD" and task T0; the released version 1 format, `CHANGELOG.md` 0.48.0.
- requirements:
  - R1: a version 2 policy holds one entry per domain (name, globs, class, checks); the parser rejects an unknown key, a repeated name, and a `checks` list without both an `--expect pass` and an `--expect violation` wrapper | acceptance: `cd cli && bun test tests/unit/plan/policy.test.ts` | source: spec PR 4 R1
  - R2: a version 1 file is refused with the exact edit named, and a diff that replaces it with a valid version 2 passes | acceptance: `cd cli && bun test tests/unit/plan/policy.test.ts` | source: spec PR 4 R2
  - R3: an approving gate on a changed path that a domain matches needs the domain's class and each of its check commands, byte for byte; a wrapper around `true` does not stand in for them | acceptance: `bash scripts/ci/test-plan-guard.sh` | source: spec PR 4 T0 and FACTS
  - R4: dropping or lowering any part of a domain needs an owner decision line for that part, and so does deleting a version 1 file or replacing it with an empty `domains` list | acceptance: `bash scripts/ci/test-plan-guard.sh` | source: spec PR 4 T0
  - R5: a repository without a policy file gets the same answers as before | acceptance: `bash scripts/ci/test-plan-guard.sh` and `bash scripts/ci/test-plan-guard.sh --range` | source: brief acceptance
- non-goals:
  - NG1: a `.monows/proof-policy.json` file in this repository; the first domain adds it.
  - NG2: a compatibility layer for version 1.
  - NG3: the version 1 wording in `skills/stages/check/references/`, which a later step rewrites.

## Phases and Verification
- approach: move the policy parser and the wrapper-text reader from `guard.ts` to `cli/src/plan/policy.ts`, and compare domains there; `guard.ts` keeps the git reads and the refusals. Rejected: a parser that reads both versions, since no repository is known to hold a version 1 file.
- risks: the parser needs the wrapper reader and `guard.ts` needs both → the reader moves with the parser, so there is no import cycle; `check/formal.ts` imports the option parser from `guard.ts` → `guard.ts` re-exports it.
- seams: existing: `runGuard`, `checkBlock`, `checkOldShape`, `scripts/ci/test-plan-guard.sh`. New: `parseProofPolicy`, `matchedDomains`, `policyLosses` in `cli/src/plan/policy.ts`.
- constraints: `src/plan` imports nothing from `src/check`; no edit to `cli/src/plan/{types,block,model,verbs,merge,migrate}.ts`.
- recovery: revert the commit; no file format on disk depends on it yet.
- phase_slug: `record`
  status: done
  - goal: R1, R2, R3, R4, R5 | depends_on: none
  - surfaces: `cli/src/plan/policy.ts`, `cli/src/plan/guard.ts`, their unit tests, `scripts/ci/test-plan-guard.sh`, the triage row for `policy.ts` | avoided: `skills/**`, `AGENTS.md`, `CHANGELOG.md`
  - escalate_when: a repository is found that holds a version 1 policy file.
  - wave 1:
    - T1 version 2 record (owner: engineer, writes the surfaces above only) — output: parser, domain demand and weakening rule — check: `cd cli && test -f tests/unit/plan/policy.test.ts && bun run typecheck && bun test tests/unit/plan/policy.test.ts tests/unit/plan/guard.test.ts` — stop_if: a repository without a policy file changes its answers
  - phase check: `cd cli && test -f tests/unit/plan/policy.test.ts && bun run typecheck && bun test tests/unit/plan/policy.test.ts tests/unit/plan/guard.test.ts` `bash scripts/ci/test-plan-guard.sh` `bash scripts/ci/test-plan-guard.sh --range` `bash scripts/ci/test-formal-pilot.sh --check-report`

## Log
- 2026-12-25T12:19:15Z — record — decision — the branch moved from c06c0470 onto PR #455 (4e0f0a81); patch-ids of the three code commits are unchanged and the verifier judged the moved head
- 2026-12-25T12:19:15Z — record — decision — accepted as follow-ups: a domain may declare a wrapper around true as its own check, and check.md still describes version 1 until the formal-domains change
- 2026-12-25T12:19:40Z — plan — decision — absorb: CHANGELOG.md entry; the version 2 wording of the check references lands with the formal-domains change

## Validation
- 2026-12-25T12:19:15Z — phase `record` — verdict: APPROVED — mode: full
  - `cd cli && test -f tests/unit/plan/policy.test.ts && bun run typecheck && bun test tests/unit/plan/policy.test.ts tests/unit/plan/guard.test.ts` — exit 0
  - `bash scripts/ci/test-plan-guard.sh` — exit 0
  - `bash scripts/ci/test-plan-guard.sh --range` — exit 0
  - `bash scripts/ci/test-formal-pilot.sh --check-report` — exit 0
  - scope: on target
  - proof_classes: output,unit,integration
  - requirements: R1, R2, R3, R4, R5 met
  - rollback_point: 4e0f0a815314db3acb782a021afcf6f7d81cb9e5
  - judge: independent
  - judge_model: opus
  - judged_sha: 60995e4f57858d85d68b1c129ed44e90d8247b9c
  - proof_gaps: none

## Current State and Next Action
- active_phase: none
- lifecycle_status: completed
- blockers: none
- open_items: none
- exact_next_action: none (closed; the PR waits for the owner)
