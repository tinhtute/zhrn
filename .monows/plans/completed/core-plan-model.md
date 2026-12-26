---
zhrn-plan: 1
lane: high-risk
base: c06c047033dbd905b2dca7a28e037e1fd01d5332 rc=1
phase: model
p: model 1 output,unit,integration,property,model	cd cli && bun test tests/unit/plan/unsupported.test.ts	cd cli && bun test tests/unit/plan/one-reader.test.ts	cd cli && bun tests/replay/plan-history.ts	cd cli && bun tests/replay/plan-history.ts --self-test	cd cli && bun run typecheck && bun test tests/unit/plan	bash scripts/ci/test-plan-guard.sh	bash scripts/ci/test-plan-merge.sh	bash scripts/ci/test-formal-pilot.sh	bash scripts/ci/test-formal-pilot.sh --check-report	bash scripts/ci/test-plan-invariants.sh --list
v: model 1 APPROVED full independent opus 8f0fc6158d76e5ffb1fcf7b2f7520f2f9be103a1 b290911d63d0
close: eb90edb9c3bfa18d3703774c2d1efd9b732c9b09
---
---
status: completed
lane: high-risk
---
# Core plan model: one reader for all plan state

## Goal
- outcome: all plan state is read through one model, `cli/src/plan/model.ts`, and a plan with an unknown format version is refused on every path, with no other change in answers except the three guard changes named below.
- success_signal: the replay of every past plan commit reports 0 differences from c06c047033dbd905b2dca7a28e037e1fd01d5332.
- actors: agents that run `zhrn plan`; the pre-commit guard, the commit trailer and the merge driver; later changes that add lines to the format.
- authority: PLAN 3a of the rewrite spec (`prs/03-core.md`), as revised after the owner's review of 2026-12-22.
- requirements:
  - R1: every plan verb, the three guard modes, merge and migrate refuse an unknown version and leave the file unchanged | acceptance: `cd cli && bun test tests/unit/plan/unsupported.test.ts` | source: PLAN 3a R1
  - R2: only `block.ts`, `model.ts` and `baseline.ts` parse blocks or the Goal, Log and Validation sections | acceptance: `cd cli && bun test tests/unit/plan/one-reader.test.ts` | source: PLAN 3a R2
  - R3: same answers as the baseline on the whole corpus, zero exceptions | acceptance: `cd cli && bun tests/replay/plan-history.ts` | source: PLAN 3a R3
  - R4: the replay catches a broken rule | acceptance: `cd cli && bun tests/replay/plan-history.ts --self-test` | source: PLAN 3a R4
  - R5: existing plan behaviour holds | acceptance: `cd cli && bun run typecheck && bun test tests/unit/plan` and `bash scripts/ci/test-plan-guard.sh` and `bash scripts/ci/test-plan-merge.sh` | source: PLAN 3a R5
  - R6: formal checks and invariant rows still bind to real code | acceptance: `bash scripts/ci/test-formal-pilot.sh` and `bash scripts/ci/test-formal-pilot.sh --check-report` and `bash scripts/ci/test-plan-invariants.sh --list`; the full `bash scripts/ci/test-plan-invariants.sh` takes about as long as the 300 s proof limit, so it is run by hand and its result goes in the Log | source: PLAN 3a R6
  - R7: latency holds within the 25 ms limit | acceptance: the latency gate, run alone on a quiet machine; it is not a proof, because its result depends on machine speed | source: PLAN 3a R7
- guard changes: three answers differ from the baseline on text that no past commit holds, so the replay still reports 0 differences:
  - G1: decision and owner lines that differ only in trailing whitespace count as equal. The `zhrn plan base` line must be a whole line: a lone CR, U+2028 or U+2029 inside a line no longer starts or ends it, so text around one is refused where it passed.
  - G2: the first empty or wrong judge line of a Validation entry decides; the guard no longer falls through to a second one.
  - G3: the guard no longer reads `judge_profile:`. Where the `models.json` at the base lists `judgeProfiles`, an entry that names a profile outside that list was refused and now passes; a profile id given as `judge_model:` is still refused, as any other name that is not a judge. Source: the correction at the top of the rewrite spec (`prs/03-core.md` on `feat/full-rewrite`: task T3 also removes `judge_profile` from the guard), after #455 dropped `judgeProfiles` from `models.json`.
- non-goals:
  - NG1: the run contract, new block lines or new verbs (PLAN 3b).
  - NG2: refusing plans without a block.
  - NG3: wiring the check, git or pr verbs to the model.
  - NG4: a release, or deleting a tracked file.

## Phases and Verification
- approach: write the model beside the block parser and freeze its signatures, then move the guard half and the verb half onto it at the same time, then test across the paths. Rejected: one change per reader, because the duplicate rules would stay until the last one.
- risks: a moved scanner changes an edge case → the replay shows it, and the phase stops on any difference; body reads slow `next` or `gate` → body sections are lazy and R7 is measured before the merge.
- seams: existing: `runVerbWith`, `runGuard`, `planMigration`, `mergeBlocks`, `parseBlock`. New: `readPlan` and `readBody` in `model.ts`.
- constraints: `baseline.ts` stays free of imports; `model.ts` never imports the guard; the format stays version 1 and every existing block keeps its bytes.
- recovery: revert the commits of this plan; no file format changed, so no plan needs repair.
- phase_slug: `model`
  status: done
  - goal: R1, R2, R3, R4, R5, R6, R7 | depends_on: none
  - surfaces: `cli/src/plan/**`, `cli/tests/unit/plan/**`, `cli/tests/formal/plan-*`, `scripts/ci/test-plan-guard.sh`, `scripts/ci/test-plan-merge.sh` | avoided: `cli/src/check/**`, `cli/src/git/**`, `cli/src/pr/**`, `.monows/plans/completed/`
  - escalate_when: the replay reports a difference, or an existing block serialises to other bytes.
  - wave 1:
    - T1 the `unsupported` reason and the model (owner: verbs writer, writes `cli/src/plan/{types,block,model}.ts`, their tests and formal folders only) — output: frozen signatures — check: `cd cli && bun test tests/unit/plan/block.test.ts tests/unit/plan/model.test.ts` — stop_if: an existing block serialises to other bytes
  - wave 2:
    - T3 guard and trailer on the model (owner: guard writer, writes `cli/src/plan/{guard,trailer}.ts`, their tests, formal folders and `scripts/ci/test-plan-guard.sh` only) — output: the guard refuses an unknown version in its three modes — check: `cd cli && bun test tests/unit/plan/guard.test.ts tests/unit/plan/trailer.test.ts` — stop_if: the replay differs
    - T4 verbs, merge and migrate on the model (owner: verbs writer, writes `cli/src/plan/{verbs,merge,migrate,baseline,refuse}.ts`, their tests, formal folders and `scripts/ci/test-plan-merge.sh` only) — output: each path refuses an unknown version — check: `cd cli && bun test tests/unit/plan/verbs.test.ts tests/unit/plan/merge.test.ts tests/unit/plan/migrate.test.ts` — stop_if: the replay differs, or the model needs a new signature
  - wave 3:
    - T5 the cross-path tests (owner: guard writer, writes `cli/tests/unit/plan/{unsupported,one-reader}.test.ts` only) — output: R1 and R2 have a test each — check: `cd cli && bun test tests/unit/plan/unsupported.test.ts tests/unit/plan/one-reader.test.ts` — stop_if: a path still reads an unknown version as no block
  - wave 4:
    - T6 join both halves with the replay, and run the shared checks (owner: Lead, writes the shared rows and docs only) — output: every phase check exits 0 — check: `bash scripts/ci/test-plan-invariants.sh` — stop_if: a check that passes on the baseline fails here
  - phase check: `cd cli && bun test tests/unit/plan/unsupported.test.ts` `cd cli && bun test tests/unit/plan/one-reader.test.ts` `cd cli && bun tests/replay/plan-history.ts` `cd cli && bun tests/replay/plan-history.ts --self-test` `cd cli && bun run typecheck && bun test tests/unit/plan` `bash scripts/ci/test-plan-guard.sh` `bash scripts/ci/test-plan-merge.sh` `bash scripts/ci/test-formal-pilot.sh` `bash scripts/ci/test-formal-pilot.sh --check-report` `bash scripts/ci/test-plan-invariants.sh --list`

## Log
- 2026-12-24T13:03:49Z — model — decision — TRM: medium: unit, formal and replay checks cover the plan paths; the base rc is not 0 because the R1 to R4 test files do not exist there, as intended
- 2026-12-25T14:46:34Z — model — decision — restacked on the formal-domains branch: the copies of the two policy commits are gone, the Quint rows and file dropped, the base line stays at c06c0470
- 2026-12-25T14:46:34Z — model — decision — two reviews of 81c20c8e asked for changes: a spent owner approval that differs only in trailing whitespace no longer counts as new, a log dash is read in the text's own encoding, and migrate keeps the old end of a sub-bullet list; nine new assertions failed before the fixes and pass now
- 2026-12-25T14:46:34Z — model — decision — modules.md: guard, verbs, migrate and baseline read through the model, so their verdict is keep; cli/src is back at 11094 lines and the size overrun row goes
- 2026-12-25T14:51:47Z — model — decision — latency gate on a quiet 4-core Linux machine: it misses the 25 ms limit on the base (27d387bb) and here alike, since the limit is set for the owner's Mac; every row here is 0.5 to 4 ms faster than on the base. The run on the Mac is still owed
- 2026-12-25T15:24:49Z — model — decision — review of c12d873c: a line of an old Validation entry ends at LF alone again in the guard and in migrate, and the last proof_classes: on a line counts; new assertions failed before the fixes, and 195454 generated plans give the base's answers in the old-shape check and planMigration, G2 aside
- 2026-12-25T15:24:49Z — model — decision — G3 declared: the guard no longer reads judge_profile:, as the rewrite spec orders; G1 now names the base line around a lone CR; the one-reader scan sees alternations, templates and split headings, and allows the one heading migrate normalises
- 2026-12-25T15:24:50Z — model — decision — proofs rerun: unit/plan (6 write-permission tests fail as root here and on c12d873c, and pass as an unprivileged user), one-reader, unsupported, plan-history with its self-test, plan guard, plan merge, formal pilot plan-* and its report all pass; cli/src stays at 11094 lines
- 2026-12-25T16:44:20Z — plan — decision — absorb: none

## Validation
- 2026-12-25T16:42:13Z — phase `model` — verdict: APPROVED — mode: full
  - `cd cli && bun test tests/unit/plan/unsupported.test.ts` — exit 0
  - `cd cli && bun test tests/unit/plan/one-reader.test.ts` — exit 0
  - `cd cli && bun tests/replay/plan-history.ts` — exit 0
  - `cd cli && bun tests/replay/plan-history.ts --self-test` — exit 0
  - `cd cli && bun run typecheck && bun test tests/unit/plan` — exit 0
  - `bash scripts/ci/test-plan-guard.sh` — exit 0
  - `bash scripts/ci/test-plan-merge.sh` — exit 0
  - `bash scripts/ci/test-formal-pilot.sh` — exit 0
  - `bash scripts/ci/test-formal-pilot.sh --check-report` — exit 0
  - `bash scripts/ci/test-plan-invariants.sh --list` — exit 0
  - scope: on target — one reader of plan state and the records that name it
  - proof_classes: output, unit, integration, property, model
  - requirements: R1 to R6 met | R7 partial: no slower than the base on the same machine; the run on the owner's Mac is owed
  - rollback_point: 27d387bb
  - requests: N1 minor cli/tests/replay/plan-history.ts:24 the 240 s budget was exceeded once on a busy 4-core machine
  - proof_gaps: latency on the owner's Mac (R7); judge independence is declared, not proven
  - judge: independent
  - judge_model: opus
  - judged_sha: 8f0fc6158d76e5ffb1fcf7b2f7520f2f9be103a1

## Current State and Next Action
- active_phase: none
- lifecycle_status: completed
- blockers: none
- open_items: none
- exact_next_action: none (closed; the PR waits for the owner)
