---
zhrn-plan: 1
lane: high-risk
base: b9cf73651c6cbb94f8e74f5eb5a7d02750fc5568 rc=1
until: merged
roles: owner owner
phase: drop
a: goal 1 yes agent b9cf73651c6cbb94f8e74f5eb5a7d02750fc5568 1d5915ef9fe3
p: drop 1 output,unit,integration	test ! -e skills/poteto/playbooks/autopilot.md && test -z "$(git grep -l 'autopilot[.]md' -- skills agents scripts)"	grep -q '"autopilot".*playbooks/autonomous-run.md' skills/poteto/SKILL.md && bash scripts/ci/test-notice-pin.sh	grep -q 'autonomous-run: a problem beside the goal' scripts/ci/test-skill-scripts.sh && bash scripts/ci/test-skill-scripts.sh	bash scripts/ci/test-autonomous-run.sh --live && bash scripts/ci/test-autonomous-run.sh --selftest
v: drop 1 APPROVED full independent opus 79a30b580f47f05e5bca8f9bb6520bf6c3a79a85 e0fde88bd5d2
close: 71bd52f9faeb90987691ad75bc817a5c9e28b9ca
---
# drop-autopilot

## Goal
- outcome: `autopilot.md` is gone, the word "autopilot" still starts the `autonomous-run` playbook, and that playbook lets a run fix a problem outside its goal only under the owner's three conditions.
- success_signal: no file of the old playbook, no live text that names it, the route still there, and the text check for the three conditions passes.
- actors: the owner, who decided both; the coordinator agent that runs the playbook.
- authority: the owner's go on 2026-12-26 to the list of four: delete `autopilot.md` in a small PR and merge it, and let an agent fix a related problem when it blocks the goal, can be undone and sits in its own PR.
- assumptions:
  - the owner allowed the fix, not its merge: a fix PR the owner did not name stops at verified, as the queue rules already say for any other PR.
  - finished plans, the changelog of released versions and fixtures keep the old name, because they are history.
- requirements:
  - R1: the old playbook file is gone and nothing live names it | acceptance: `test ! -e skills/poteto/playbooks/autopilot.md && test -z "$(git grep -l 'autopilot[.]md' -- skills agents scripts)"` | source: owner
  - R2: "autopilot" still routes to the new playbook, and the credits hold | acceptance: `grep -q '"autopilot".*playbooks/autonomous-run.md' skills/poteto/SKILL.md && bash scripts/ci/test-notice-pin.sh` | source: owner
  - R3: the playbook states the three conditions | acceptance: `grep -q 'autonomous-run: a problem beside the goal' scripts/ci/test-skill-scripts.sh && bash scripts/ci/test-skill-scripts.sh` | source: owner
  - R4: a rollback that leaves the bad version running is not read as one that worked, and the check for it fails when the guard is gone | acceptance: `bash scripts/ci/test-autonomous-run.sh --live && bash scripts/ci/test-autonomous-run.sh --selftest` | source: open minor of the review of PR 483
- non-goals:
  - NG1: changes in `cli/src/plan`; another PR fixes the gaps found there.
  - NG2: redrawing `site/assets/workflow.tldraw` and its picture, where the word "autopilot" is a label that still works.

## Phases and Verification
- approach: delete the file, fix the credit that points at it, replace the one scope rule. Rejected: keeping a stub that points to the new playbook, because the route already does that.
- risks: a run uses the rule to widen its work → all three conditions have to hold, the choice is logged, and the fix PR does not merge without the owner.
- recovery: revert the commit; the old file comes back with it.
- phase_slug: `drop`
  status: done
  - goal: R1, R2, R3, R4 | depends_on: none
  - surfaces: `skills/poteto/**`, `scripts/ci/test-autonomous-run.sh`, `scripts/ci/test-skill-scripts.sh`, `CHANGELOG.md` | avoided: `cli/**`, `.monows/plans/completed/`
  - escalate_when: the text gives a run more than the three conditions allow.
  - tasks:
    - T1 delete, credit, rule and its check (owner: coordinator) — check: `bash scripts/ci/test-skill-scripts.sh` — stop_if: a live text still needs the old file

## Log
- 2026-12-26T10:09:04Z — drop — decision — independent review of ab4025c9: REQUEST_CHANGES, 1 major (a fix PR that waits for the owner is a second stop the text denied), 4 minor; all fixed
- 2026-12-26T10:15:42Z — drop — decision — second review, of 79a30b58: APPROVED, 5 minor left open and listed in the PR
- 2026-12-26T10:15:42Z — drop — decision — absorb: guard scripts/ci/test-skill-scripts.sh and the new selftest row of scripts/ci/test-autonomous-run.sh

## Validation
- 2026-12-26T10:15:42Z — phase `drop` — verdict: APPROVED — mode: full
  - the four proofs of the phase — exit 0 each, rerun by the reviewer at 79a30b58
  - `bash scripts/ci/test-behaviour-list.sh` — exit 0
  - `bash scripts/ci/validate-skills.sh` — exit 0
  - scope: on target
  - proof_classes: output,unit,integration
  - requirements: R1, R2, R3, R4 met
