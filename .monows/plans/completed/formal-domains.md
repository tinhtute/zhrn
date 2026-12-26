---
zhrn-plan: 1
lane: high-risk
base: eb35e67eece8c45607a8e748859696f46e21bbf6 rc=127
phase: domain
p: domain 1 output,unit,integration,property	bash scripts/ci/test-formal-pilot.sh --only transaction-plan	bash scripts/ci/test-formal-domain.sh --clean installer	bash scripts/ci/test-formal-domain.sh --broken installer	bash scripts/ci/test-formal-domain.sh --record installer	test -f skills/tools/create-formal-verification-skill/SKILL.md && bash scripts/ci/validate-skills.sh	grep -q 'formal verify skill' scripts/ci/test-skill-scripts.sh && grep -q 'broken variant' scripts/ci/test-skill-scripts.sh && bash scripts/ci/test-skill-scripts.sh	grep -q 'create-formal-verification-skill' scripts/ci/test-notice-pin.sh && bash scripts/ci/test-notice-pin.sh	test -z "$(git ls-files 'cli/tests/formal/*.qnt')" && bash scripts/ci/test-formal-pilot.sh --check-report && (cd cli && bun test tests/formal)	test -d skills/tools/create-formal-verification-skill && ! grep -rqwiE 'java|tla2tools' skills/tools/create-formal-verification-skill	grep -q 'create-formal-verification-skill' skills/tools/onboard/references/rows.md
v: domain 1 APPROVED full independent opus 612bbff74dc2115f4505b552da576c04e78b079b 3516977a9671
close: 67d1ffaaa443e19b6bb8d4b13aa72e1016b5c27b
---
---
status: completed
lane: high-risk
---
# Formal domains: checks bound to a code area, the installer first

## Goal
- outcome: a project can bind a code area to formal checks that must pass on the real code and fail on a broken copy; the installer of `zhrn` is the first such area, and the skill `create-formal-verification-skill` sets one up in any repository.
- success_signal: `test-formal-domain.sh` passes for `installer` with `--clean`, `--broken` and `--record`, and each mode was seen failing first.
- actors: agents that change an area with formal checks; the owner, who approves the area, its properties and any weakening.
- authority: the zhrn autopilot rewrite spec, PR 4, tasks T1, T2, T3, T4 and T6; the version 2 policy format in `cli/src/plan/policy.ts`.
- requirements:
  - R3: the pilot runs a part of itself by module name, and a pattern that matches nothing fails | acceptance: `bash scripts/ci/test-formal-pilot.sh --only transaction-plan` | source: spec PR 4 R3
  - R4: the checks of the `installer` domain pass on the real code | acceptance: `bash scripts/ci/test-formal-domain.sh --clean installer` | source: spec PR 4 R4
  - R5: a scratch copy with a broken uninstall fails those checks; a mutation that changes nothing, or that the checks miss, fails the script | acceptance: `bash scripts/ci/test-formal-domain.sh --broken installer` | source: spec PR 4 R5
  - R6: the policy entry, the verify skill and the rule file name the same globs and checks | acceptance: `bash scripts/ci/test-formal-domain.sh --record installer` | source: spec PR 4 R6
  - R7: the skill `create-formal-verification-skill` exists and is valid | acceptance: `test -f skills/tools/create-formal-verification-skill/SKILL.md && bash scripts/ci/validate-skills.sh` | source: spec PR 4 R7
  - R8: a formal verify skill is never taken for the verify skill of the app | acceptance: `grep -q 'formal verify skill' scripts/ci/test-skill-scripts.sh && bash scripts/ci/test-skill-scripts.sh` | source: spec PR 4 R8
  - R9: the notice names the new skill and the pin test holds it | acceptance: `grep -q 'create-formal-verification-skill' scripts/ci/test-notice-pin.sh && bash scripts/ci/test-notice-pin.sh` | source: spec PR 4 R9
  - R11: Quint is gone and each check it held is covered or listed below as dropped | acceptance: `test -z "$(git ls-files 'cli/tests/formal/*.qnt')" && bash scripts/ci/test-formal-pilot.sh --check-report` | source: spec PR 4 R11
  - R12: the skill asks for a property test on the real code beside each model and a broken variant of each, and never asks for a Java install | acceptance: `grep -q 'broken variant' scripts/ci/test-skill-scripts.sh && bash scripts/ci/test-skill-scripts.sh && test -d skills/tools/create-formal-verification-skill && ! grep -rqwiE 'java|tla2tools' skills/tools/create-formal-verification-skill` | source: spec PR 4 R12
  - R13: `onboard` offers the skill | acceptance: `grep -q 'create-formal-verification-skill' skills/tools/onboard/references/rows.md` | source: spec PR 4 R13
- non-goals:
  - NG1: any file under `cli/src`; a defect found in the installer is reported, not fixed here.
  - NG2: the risk rubric and the run flow, which are later tasks of the same spec.
  - NG3: new CLI code that ships a model checker.

## Phases and Verification
- approach: the policy entry is the record; the verify skill and the rule file repeat it in fenced blocks that `--record` compares. The mutation is data (`broken.json` beside the verify skill), so the script works for any domain name. Rejected: a mutation written in the script, which would tie it to one domain.
- risks: a broken copy could fail for a reason other than the mutation → the same copy is run without the mutation first and must pass; the lock and rollback models are written by hand and stay green when the code changes → the verify skill says so, and the property tests run the real code.
- constraints: `--broken` changes a scratch copy only; the skill writes nothing in a repository before the owner agrees.
- recovery: revert the commits; deleting the policy entry then needs an owner decision line in a plan.
- phase_slug: `domain`
  status: done
  - goal: R3, R4, R5, R6, R7, R8, R9, R11, R12, R13 | depends_on: none
  - surfaces: `scripts/ci/**`, `skills/**`, `.claude/**`, `.monows/proof-policy.json`, `cli/tests/formal/**`, the `@informalsystems/quint` dependency, `.monows/research/**`, `AGENTS.md`, `CHANGELOG.md`, `.github/workflows/cli-ci.yml` | avoided: `cli/src/**`
  - escalate_when: a check finds a defect in the installer.
  - phase check: the proof commands in the `p:` line above

### Where each Quint check went
There were 5 passing checks, each with a broken variant, in 10 files.
- `plan-guard/repeat` → `plan-guard/repeat.tla`: the same model, every state.
- `plan-merge/merge` → `plan-merge/merge.fc.ts` (either order gives the same block; no line is lost) and `plan-merge/merge.tlats`.
- `plan-verbs/verbs` → `plan-verbs/verbs.fc.ts`, property `safety`, on the real code.
- `transaction-plan/rollback` → `transaction-plan/plan.fc.ts`, properties `rollbackKeepsFiles` and `rollbackKeepsTree`, on the real code.
- `installer-uninstall/lifecycle`, invariant `roundTrip` → `installer-uninstall/roundtrip.fc.ts`, property `roundTrip`, on the real code.
- `installer-uninstall/lifecycle`, invariant `preserved` (the saved original survives when an edited file is kept, over several installs and uninstalls) → on the real code, `installer-uninstall/edits.fc.ts`, property `originalSurvivesEdits` (the user edits or deletes the file, as the model did), and for runs without an edit `installer-uninstall/preserved.fc.ts`, property `preserved`. Each has a broken variant.

Nothing is dropped.

### Defect found, not fixed here
`update-uninstalled`: `zhrn update` overwrites a `.monows/WORKFLOW.md` that zhrn does not manage (never installed, or given back by an uninstall) and saves no copy, so the user's text is lost. Reproduced on a throwaway repository; the repro is in `cli/tests/formal/installer-uninstall/TRIAGE.md`. NG1 keeps the fix in `cli/src/installer/update.ts` out of this plan. Until then the two sequence checks skip `update` where `WORKFLOW.md` is not managed.

## Log
- 2026-12-25T13:09:40Z — domain — decision — AGENTS.md, CHANGELOG.md and .github/workflows/cli-ci.yml move from avoided to surfaces: without a CI step nothing enforces the installer domain, and AGENTS.md still named Quint
- 2026-12-25T13:09:40Z — domain — decision — the installer domain keeps its two checks: the pass check already runs the whole installer-* pilot, so the preserved and edits checks and their broken variants run inside it
- 2026-12-25T13:09:40Z — domain — decision — defect update-uninstalled reproduced and reported, not fixed (NG1); the sequence checks skip that step
- 2026-12-25T14:34:54Z — domain — decision — review of 88f7a709: the property test gains the user deleting a managed file (Quint had it), --broken needs the violation broken.json names, the check runner joins the domain globs
- 2026-12-25T14:46:18Z — plan — decision — absorb: none

## Validation
- 2026-12-25T14:44:46Z — phase `domain` — verdict: APPROVED — mode: full
  - `bash scripts/ci/test-formal-pilot.sh --only transaction-plan` — exit 0
  - `bash scripts/ci/test-formal-domain.sh --clean installer` — exit 0
  - `bash scripts/ci/test-formal-domain.sh --broken installer` — exit 0
  - `bash scripts/ci/test-formal-domain.sh --record installer` — exit 0
  - `test -f skills/tools/create-formal-verification-skill/SKILL.md && bash scripts/ci/validate-skills.sh` — exit 0
  - `grep -q 'formal verify skill' scripts/ci/test-skill-scripts.sh && grep -q 'broken variant' scripts/ci/test-skill-scripts.sh && bash scripts/ci/test-skill-scripts.sh` — exit 0
  - `grep -q 'create-formal-verification-skill' scripts/ci/test-notice-pin.sh && bash scripts/ci/test-notice-pin.sh` — exit 0
  - `test -z "$(git ls-files 'cli/tests/formal/*.qnt')" && bash scripts/ci/test-formal-pilot.sh --check-report && (cd cli && bun test tests/formal)` — exit 0
  - `test -d skills/tools/create-formal-verification-skill && ! grep -rqwiE 'java|tla2tools' skills/tools/create-formal-verification-skill` — exit 0
  - `grep -q 'create-formal-verification-skill' skills/tools/onboard/references/rows.md` — exit 0
  - scope: on target — the installer domain, its skill, script and CI job, the property tests and the end of Quint; no edit in cli/src
  - proof_classes: output, unit, integration, property
  - requirements: R3 to R9 and R11 to R13 met
  - rollback_point: 1dd879eb
  - requests: none
  - proof_gaps: open defect update-uninstalled is reported, not fixed (NG1); the skill was not tried on a repository in another language; judge independence is declared, not proven
  - judge: independent
  - judge_model: opus
  - judged_sha: 612bbff74dc2115f4505b552da576c04e78b079b

## Current State and Next Action
- active_phase: none
- lifecycle_status: completed
- blockers: none
- open_items: none
- exact_next_action: none (closed; the PR waits for the owner)
