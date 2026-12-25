---
zhrn-plan: 1
lane: high-risk
base: eb35e67eece8c45607a8e748859696f46e21bbf6 rc=127
phase: domain
p: domain 1 output,unit,integration,property	bash scripts/ci/test-formal-pilot.sh --only transaction-plan	bash scripts/ci/test-formal-domain.sh --clean installer	bash scripts/ci/test-formal-domain.sh --broken installer	bash scripts/ci/test-formal-domain.sh --record installer	test -f skills/tools/create-formal-verification-skill/SKILL.md && bash scripts/ci/validate-skills.sh	grep -q 'formal verify skill' scripts/ci/test-skill-scripts.sh && grep -q 'broken variant' scripts/ci/test-skill-scripts.sh && bash scripts/ci/test-skill-scripts.sh	grep -q 'create-formal-verification-skill' scripts/ci/test-notice-pin.sh && bash scripts/ci/test-notice-pin.sh	test -z "$(git ls-files 'cli/tests/formal/*.qnt')" && bash scripts/ci/test-formal-pilot.sh --check-report && (cd cli && bun test tests/formal)	test -d skills/tools/create-formal-verification-skill && ! grep -rqwiE 'java|tla2tools' skills/tools/create-formal-verification-skill	grep -q 'create-formal-verification-skill' skills/tools/onboard/references/rows.md
---
---
status: active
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
  status: planned
  - goal: R3, R4, R5, R6, R7, R8, R9, R11, R12, R13 | depends_on: none
  - surfaces: `scripts/ci/**`, `skills/**`, `.claude/**`, `.monows/proof-policy.json`, `cli/tests/formal/**`, the `@informalsystems/quint` dependency | avoided: `cli/src/**`, `AGENTS.md`, `CHANGELOG.md`, `.github/**`
  - escalate_when: a check finds a defect in the installer.
  - phase check: the proof commands in the `p:` line above

### Where each Quint check went
There were 5 passing checks, each with a broken variant, in 10 files.
- `plan-guard/repeat` → `plan-guard/repeat.tla`: the same model, every state.
- `plan-merge/merge` → `plan-merge/merge.fc.ts` (either order gives the same block; no line is lost) and `plan-merge/merge.tlats`.
- `plan-verbs/verbs` → `plan-verbs/verbs.fc.ts`, property `safety`, on the real code.
- `transaction-plan/rollback` → `transaction-plan/plan.fc.ts`, properties `rollbackKeepsFiles` and `rollbackKeepsTree`, on the real code.
- `installer-uninstall/lifecycle`, invariant `roundTrip` → `installer-uninstall/roundtrip.fc.ts`, property `roundTrip`, on the real code.
- Dropped: `installer-uninstall/lifecycle`, invariant `preserved` (the saved original survives when an edited file is kept, over several installs and uninstalls). The model was written by hand, found no defect and could drift from the code. The property `keepsEdits` and `cli/tests/unit/installer/uninstall.test.ts` cover the single-pass case; no check covers the repeated one.

## Log

## Validation

## Current State and Next Action
- active_phase: domain
- lifecycle_status: in-progress
- blockers: none
- open_items: none
- exact_next_action: check phase domain (an independent verifier gates it)
