---
zhrn-plan: 1
lane: high-risk
base: 2eeffd6c1b70b89066972e4c2e7494771561870e rc=1
phase: slp
p: slp 1 output,unit,integration	grep -q '^| Supervisor (optional) |' skills/poteto/playbooks/teamwork.md && grep -q 'BLOCKED (spec | premise | scope)' skills/poteto/playbooks/teamwork.md && grep -q 'WORKSPACE_PROTOCOL.md' skills/poteto/playbooks/teamwork.md && ! grep -qE 'TeamworkRuntime|zhrn teamwork|sub-lead|fixed tick|Standing Orders' skills/poteto/playbooks/teamwork.md	grep -q '"teamwork", "slp" | .playbooks/teamwork.md' skills/poteto/SKILL.md && grep '^description:' skills/poteto/SKILL.md | grep -q 'teamwork or slp' && bash scripts/ci/validate-skills.sh	grep -q 'A premise that fails during the work stops you too' skills/stages/work/references/operator-rules.md && grep -q 'tell every other worker whose brief rests on that premise' skills/stages/work/references/work-swarm.md && grep -q 'mark each constraint .owner. or .design choice.' skills/stages/work/references/work-swarm.md	! git grep -nE 'L5|Standing Orders|ZHRN_SUPERVISOR_TICK' -- skills/stages skills/poteto	test -s site/assets/teamwork-slp.png && test -s site/assets/teamwork-slp.svg && grep -q '(site/assets/teamwork-slp.png)' README.md	bash scripts/ci/test-notice-pin.sh && bash scripts/ci/test-brief-card.sh && bash scripts/ci/test-writing-rules.sh	bash scripts/ci/test-skill-scripts.sh
v: slp 1 APPROVED full independent opus 648cce5b85590153cb4a08e528c91f30baefba45 81e3e7354087
---
---
status: active
lane: high-risk
---
# Teamwork on SLP: rebuild the playbook on the Supervisor, Lead, Peer model

## Goal
- outcome: the `teamwork` playbook follows the SLP model, answers to "slp" as well as "teamwork", and the README shows its diagram; `swarm` and `autopilot` change only where issue #462 says so.
- success_signal: every requirement check fails on 2eeffd6c or guards a suite, and passes on the branch.
- actors: agents that load the `poteto` and `work` skills; the owner of a multi-day program.
- authority: issue #462; the owner decided on 2026-12-25 that `teamwork` stays, rebuilt on SLP.
- requirements:
  - R1: `teamwork.md` is the short SLP playbook: roles, shapes, a finding that can change the plan, a Log written on change, an optional `WORKSPACE_PROTOCOL.md` | acceptance: `grep -q '^| Supervisor (optional) |' skills/poteto/playbooks/teamwork.md && grep -q 'BLOCKED (spec | premise | scope)' skills/poteto/playbooks/teamwork.md && grep -q 'WORKSPACE_PROTOCOL.md' skills/poteto/playbooks/teamwork.md && ! grep -qE 'TeamworkRuntime|zhrn teamwork|sub-lead|fixed tick|Standing Orders' skills/poteto/playbooks/teamwork.md` | source: issue #462 items 1, 5, 6, 7
  - R2: "slp" is a second keyword in the route row and the skill description | acceptance: `grep -q '"teamwork", "slp" | .playbooks/teamwork.md' skills/poteto/SKILL.md && grep '^description:' skills/poteto/SKILL.md | grep -q 'teamwork or slp' && bash scripts/ci/validate-skills.sh` | source: issue #462 item 2
  - R3: a premise that fails during the work stops it, the Lead answers the same worker and tells the others it affects, and a brief marks each constraint `owner` or `design choice` | acceptance: `grep -q 'A premise that fails during the work stops you too' skills/stages/work/references/operator-rules.md && grep -q 'tell every other worker whose brief rests on that premise' skills/stages/work/references/work-swarm.md && grep -q 'mark each constraint .owner. or .design choice.' skills/stages/work/references/work-swarm.md` | source: issue #462 items 3, 4
  - R4: trust level L5 and Standing Orders are gone from the stage and poteto skills | acceptance: `! git grep -nE 'L5|Standing Orders|ZHRN_SUPERVISOR_TICK' -- skills/stages skills/poteto` | source: issue #462 "Goes"
  - R5: the README shows the diagram and links its source | acceptance: `test -s site/assets/teamwork-slp.png && test -s site/assets/teamwork-slp.svg && grep -q '(site/assets/teamwork-slp.png)' README.md` | source: owner request 2026-12-25
  - R6: the notice, brief-card and writing-rule guards and the skill script tests still pass | acceptance: `bash scripts/ci/test-notice-pin.sh && bash scripts/ci/test-brief-card.sh && bash scripts/ci/test-writing-rules.sh` and `bash scripts/ci/test-skill-scripts.sh` | source: AGENTS.md § Gate Commands
- non-goals:
  - NG1: deleting the `zhrn teamwork` command, its adapters and tests, or the `sub-lead` agent; #455 does that.
  - NG2: moving the playbooks to `skills/poteto-mode/`; step 2 of the plan in #448 does that.
  - NG3: the scratch runs and the real program under "Done when" in #462; the issue stays open for them.
  - NG4: merging.

## Phases and Verification
- approach: one phase, because the playbook relies on the two `work` reference edits and must land with them. Rejected: a second playbook beside the old one (two texts for one job drift apart).
- risks: `swarm` and `autopilot` read the same two references → only the premise answer, the constraint marks and the L5 removal change there; #455 deletes the playbook → the PR says what #455 has to keep.
- seams: existing: `validate-skills.sh`, `test-notice-pin.sh`, `test-brief-card.sh`, `test-writing-rules.sh`, `test-skill-scripts.sh`. New: none.
- constraints: no file deleted; no edit under `cli/`, `agents/` or `.monows/plans/completed/`.
- recovery: revert the branch's commits; nothing else depends on it.
- phase_slug: `slp`
  status: done
  - goal: R1, R2, R3, R4, R5, R6 | depends_on: none
  - surfaces: `skills/poteto/`, `skills/stages/work/references/{operator-rules,work-swarm}.md`, `skills/stages/README.md`, `.claude/skills/verify-zhrn/features/pr-state.md`, `README.md`, `site/assets/` | avoided: `cli/`, `agents/`, `scripts/`, `.github/`
  - escalate_when: a guard has to be weakened for the new text to pass.
  - wave 1:
    - T1 replace the playbook, add the keyword, edit the two `work` references and the text that named ticks, L5 or Standing Orders (owner: Lead, writes `skills/` and `.claude/skills/verify-zhrn/features/pr-state.md` only) — output: R1 to R4 pass — check: `! git grep -nE 'L5|Standing Orders|ZHRN_SUPERVISOR_TICK' -- skills/stages skills/poteto` — stop_if: `swarm` or `autopilot` needs a change issue #462 does not name
    - T2 add the diagram and its README entry (owner: Lead, writes `site/assets/` and `README.md` only) — output: R5 passes — check: `test -s site/assets/teamwork-slp.png && test -s site/assets/teamwork-slp.svg && grep -q '(site/assets/teamwork-slp.png)' README.md` — stop_if: none
  - phase check: `grep -q '^| Supervisor (optional) |' skills/poteto/playbooks/teamwork.md && grep -q 'BLOCKED (spec | premise | scope)' skills/poteto/playbooks/teamwork.md && grep -q 'WORKSPACE_PROTOCOL.md' skills/poteto/playbooks/teamwork.md && ! grep -qE 'TeamworkRuntime|zhrn teamwork|sub-lead|fixed tick|Standing Orders' skills/poteto/playbooks/teamwork.md` `grep -q '"teamwork", "slp" | .playbooks/teamwork.md' skills/poteto/SKILL.md && grep '^description:' skills/poteto/SKILL.md | grep -q 'teamwork or slp' && bash scripts/ci/validate-skills.sh` `grep -q 'A premise that fails during the work stops you too' skills/stages/work/references/operator-rules.md && grep -q 'tell every other worker whose brief rests on that premise' skills/stages/work/references/work-swarm.md && grep -q 'mark each constraint .owner. or .design choice.' skills/stages/work/references/work-swarm.md` `! git grep -nE 'L5|Standing Orders|ZHRN_SUPERVISOR_TICK' -- skills/stages skills/poteto` `test -s site/assets/teamwork-slp.png && test -s site/assets/teamwork-slp.svg && grep -q '(site/assets/teamwork-slp.png)' README.md` `bash scripts/ci/test-notice-pin.sh && bash scripts/ci/test-brief-card.sh && bash scripts/ci/test-writing-rules.sh` `bash scripts/ci/test-skill-scripts.sh`

## Log
- 2026-12-25T04:40:53Z — slp — decision — baseline: 0d7112235b9e7a8f22279d17bb1e16dc2663caaa bash scripts/ci/validate-skills.sh rc=0
- 2026-12-25T04:40:55Z — slp — decision — baseline: 0d7112235b9e7a8f22279d17bb1e16dc2663caaa bash scripts/ci/test-notice-pin.sh rc=0
- 2026-12-25T04:40:59Z — slp — decision — baseline: 0d7112235b9e7a8f22279d17bb1e16dc2663caaa bash scripts/ci/test-skill-scripts.sh rc=0
- 2026-12-25T04:40:59Z — slp — start — TRM: medium: the guards cover the edited files and master 2eeffd6c is green on them; base rc=1 is the text checks failing before the edits, as intended
- 2026-12-25T04:48:31Z — slp — decision — verifier (opus, independent) APPROVE_WITH_REQUESTS on 2eeffd6c..6d40b92c, 5 major and 3 minor; F1, F2 and F4 to F8 are fixed in the text and re-judged
- 2026-12-25T04:48:31Z — slp — decision — F3: the surfaces line omits skills/stages/check/references/check-risk.md (it named L5) and skills/stages/retro/references/retro.md (it named teamwork step 6); both edits only drop the removed name, and the phase definition stays as written
- 2026-12-25T04:48:31Z — slp — decision — skip: the full bun suite, plan invariants, formal pilot and release dry-run on this machine, no cli/node_modules here; CI runs the suite and the release dry-run on the PR
- 2026-12-25T04:48:31Z — slp/T1 — done — R1 to R4 checks exit 0 at b0f2b1ca; stop_if: not matched
- 2026-12-25T04:48:31Z — slp/T2 — done — R5 check exits 0 at b0f2b1ca
- 2026-12-25T04:50:12Z — slp — decision — verifier (opus, independent) APPROVED 2eeffd6c..648cce5b: F1 to F8 closed, no new finding, all seven proofs re-run by it with exit 0

## Validation
- 2026-12-25T04:50:12Z — phase `slp` — verdict: APPROVED — mode: full
  - `grep -q '^| Supervisor (optional) |' skills/poteto/playbooks/teamwork.md && grep -q 'BLOCKED (spec | premise | scope)' skills/poteto/playbooks/teamwork.md && grep -q 'WORKSPACE_PROTOCOL.md' skills/poteto/playbooks/teamwork.md && ! grep -qE 'TeamworkRuntime|zhrn teamwork|sub-lead|fixed tick|Standing Orders' skills/poteto/playbooks/teamwork.md` — exit 0
  - `grep -q '"teamwork", "slp" | .playbooks/teamwork.md' skills/poteto/SKILL.md && grep '^description:' skills/poteto/SKILL.md | grep -q 'teamwork or slp' && bash scripts/ci/validate-skills.sh` — exit 0; 25 skills valid
  - `grep -q 'A premise that fails during the work stops you too' skills/stages/work/references/operator-rules.md && grep -q 'tell every other worker whose brief rests on that premise' skills/stages/work/references/work-swarm.md && grep -q 'mark each constraint .owner. or .design choice.' skills/stages/work/references/work-swarm.md` — exit 0
  - `! git grep -nE 'L5|Standing Orders|ZHRN_SUPERVISOR_TICK' -- skills/stages skills/poteto` — exit 0
  - `test -s site/assets/teamwork-slp.png && test -s site/assets/teamwork-slp.svg && grep -q '(site/assets/teamwork-slp.png)' README.md` — exit 0
  - `bash scripts/ci/test-notice-pin.sh && bash scripts/ci/test-brief-card.sh && bash scripts/ci/test-writing-rules.sh` — exit 0; 20 adapted paths, fixtures refused
  - `bash scripts/ci/test-skill-scripts.sh` — exit 0; 133 passed, 0 failed
  - scope: on target — the playbook, its keyword, the references it relies on, the README diagram; the two files outside the surfaces line are in the Log (F3)
  - proof_classes: output, unit, integration
  - requirements: R1 to R6 met
  - rollback_point: 2eeffd6c
  - requests: none
  - judge: independent
  - judge_model: opus
  - judged_sha: 648cce5b85590153cb4a08e528c91f30baefba45
  - proof_gaps: the full bun suite and the release dry-run run only in CI; the scratch runs in #462 were not run (NG3); judge independence is declared, not proven

## Current State and Next Action
- active_phase: slp
- lifecycle_status: in-progress
- blockers: none
- open_items: CI on the draft PR
- exact_next_action: handoff: close the plan once CI is green on the PR
