---
zhrn-plan: 1
lane: high-risk
base: ed230b3647cda651640eb5173ac8a8eb29e84b37 rc=0
phase: keep
p: keep 1 output,integration	test "$(git diff --name-only --no-renames --diff-filter=D 2eeffd6c1b70b89066972e4c2e7494771561870e HEAD | LC_ALL=C sort | git hash-object --stdin)" = a966107403971e528485ac23bb547a601ae1436e	! git grep -n -I -E "zhrn teamwork|teamwork conformance|TeamworkRuntime|src/teamwork" -- . ":!.monows/plans" ":!.monows/research" ":!CHANGELOG.md" ":!evals" ":!cli/tests/fixtures" ":!site"	test -f skills/poteto/playbooks/teamwork.md && grep -q '"teamwork", "slp" | .playbooks/teamwork.md' skills/poteto/SKILL.md && grep '^description:' skills/poteto/SKILL.md | grep -q 'seventeen playbooks.*teamwork or slp' && grep -q '(teamwork.md)' skills/poteto/playbooks/autopilot.md && grep -q '(teamwork.md)' skills/poteto/playbooks/swarm.md && grep -q '^skills/poteto/playbooks/teamwork.md|' scripts/ci/test-notice-pin.sh && bash scripts/ci/test-notice-pin.sh
p: keep 2 output,unit,integration	test "$(git diff --name-only --no-renames --diff-filter=D 2eeffd6c1b70b89066972e4c2e7494771561870e HEAD | LC_ALL=C sort | git hash-object --stdin)" = a966107403971e528485ac23bb547a601ae1436e	! git grep -n -I -E "zhrn teamwork|teamwork conformance|TeamworkRuntime|src/teamwork" -- . ":!.monows/plans" ":!.monows/research" ":!CHANGELOG.md" ":!evals" ":!cli/tests/fixtures" ":!site"	test -f skills/poteto/playbooks/teamwork.md && grep -q '"teamwork", "slp" | .playbooks/teamwork.md' skills/poteto/SKILL.md && grep '^description:' skills/poteto/SKILL.md | grep -q 'seventeen playbooks.*teamwork or slp' && grep -q '(teamwork.md)' skills/poteto/playbooks/autopilot.md && grep -q '(teamwork.md)' skills/poteto/playbooks/swarm.md && grep -q '^skills/poteto/playbooks/teamwork.md|' scripts/ci/test-notice-pin.sh && bash scripts/ci/test-notice-pin.sh	cd cli && bun test tests/unit/cli.test.ts tests/unit/runtime
v: keep 1 APPROVED full independent opus 0470caec0dd539c5839c29a7f4b7d349ba65c227 02b479671886
---
---
status: active
lane: high-risk
---
# Keep the teamwork playbook while the zhrn teamwork command goes

## Goal
- outcome: the rebuilt `teamwork` playbook, its route, keywords, links and NOTICE rows are present, and the `zhrn teamwork` command, its adapters and the `sub-lead` agent stay removed.
- success_signal: every requirement check fails on 2eeffd6c and passes on the branch.
- actors: agents that load the `poteto` and `work` skills.
- authority: issue #462 and the text of #463, which names what #455 has to keep; the completed plan `cut-unused` is history and is not edited.
- requirements:
  - R1: exactly the approved cut list without `skills/poteto/playbooks/teamwork.md`, 42 files, is deleted (replaces R1 of `cut-unused`) | acceptance: `test "$(git diff --name-only --no-renames --diff-filter=D 2eeffd6c1b70b89066972e4c2e7494771561870e HEAD | LC_ALL=C sort | git hash-object --stdin)" = a966107403971e528485ac23bb547a601ae1436e` | source: #463 on #455
  - R2: no live file names the removed command, its adapters or its code (replaces R2 of `cut-unused`) | acceptance: `! git grep -n -I -E "zhrn teamwork|teamwork conformance|TeamworkRuntime|src/teamwork" -- . ":!.monows/plans" ":!.monows/research" ":!CHANGELOG.md" ":!evals" ":!cli/tests/fixtures" ":!site"` | source: #463 on #455
  - R3: the playbook, its route row, both keywords, the links from `autopilot.md` and `swarm.md` and its NOTICE check line are present | acceptance: `test -f skills/poteto/playbooks/teamwork.md && grep -q '"teamwork", "slp" | .playbooks/teamwork.md' skills/poteto/SKILL.md && grep '^description:' skills/poteto/SKILL.md | grep -q 'seventeen playbooks.*teamwork or slp' && grep -q '(teamwork.md)' skills/poteto/playbooks/autopilot.md && grep -q '(teamwork.md)' skills/poteto/playbooks/swarm.md && grep -q '^skills/poteto/playbooks/teamwork.md|' scripts/ci/test-notice-pin.sh && bash scripts/ci/test-notice-pin.sh` | source: #463 on #455
- non-goals:
  - NG1: the text of the playbook itself; the plan `teamwork-slp` owns it.
  - NG2: R3 to R11 of `cut-unused`; they hold unchanged.

## Phases and Verification
- approach: merge `refactor/teamwork-slp` into the cut branch and restore by hand the lines that merge without a conflict. Rejected: editing the completed plan (it is append-only).
- risks: a line that only one side changed merges silently → R3 checks the links, and R2 checks for names of removed code.
- seams: existing: `test-notice-pin.sh`. New: none.
- recovery: drop the merge commit; both source branches are unchanged.
- phase_slug: `keep`
  status: done
  - goal: R1, R2, R3 | depends_on: none
  - surfaces: `skills/poteto/`, `skills/stages/`, `scripts/ci/test-notice-pin.sh`, `scripts/ci/fixtures/notice-pin/`, `README.md`, `CHANGELOG.md`, `site/assets/` | avoided: `cli/`, `agents/`, `.github/`, `.monows/plans/completed/`
  - escalate_when: the playbook needs the removed command or the `sub-lead` agent.
  - wave 1:
    - T1 merge, resolve the conflicts and restore the links (owner: cut worker, writes the surfaces above only) — output: R1, R2, R3 pass — check: `test -f skills/poteto/playbooks/teamwork.md && grep -q '"teamwork", "slp" | .playbooks/teamwork.md' skills/poteto/SKILL.md && grep '^description:' skills/poteto/SKILL.md | grep -q 'seventeen playbooks.*teamwork or slp' && grep -q '(teamwork.md)' skills/poteto/playbooks/autopilot.md && grep -q '(teamwork.md)' skills/poteto/playbooks/swarm.md && grep -q '^skills/poteto/playbooks/teamwork.md|' scripts/ci/test-notice-pin.sh && bash scripts/ci/test-notice-pin.sh` — stop_if: the playbook names a removed command or agent
  - phase check: `test "$(git diff --name-only --no-renames --diff-filter=D 2eeffd6c1b70b89066972e4c2e7494771561870e HEAD | LC_ALL=C sort | git hash-object --stdin)" = a966107403971e528485ac23bb547a601ae1436e` `! git grep -n -I -E "zhrn teamwork|teamwork conformance|TeamworkRuntime|src/teamwork" -- . ":!.monows/plans" ":!.monows/research" ":!CHANGELOG.md" ":!evals" ":!cli/tests/fixtures" ":!site"` `test -f skills/poteto/playbooks/teamwork.md && grep -q '"teamwork", "slp" | .playbooks/teamwork.md' skills/poteto/SKILL.md && grep '^description:' skills/poteto/SKILL.md | grep -q 'seventeen playbooks.*teamwork or slp' && grep -q '(teamwork.md)' skills/poteto/playbooks/autopilot.md && grep -q '(teamwork.md)' skills/poteto/playbooks/swarm.md && grep -q '^skills/poteto/playbooks/teamwork.md|' scripts/ci/test-notice-pin.sh && bash scripts/ci/test-notice-pin.sh`

## Log
- 2026-12-25T12:21:14Z — keep — decision — the plan was added after the merge, so its base reads rc=0; before the merge, at 4e0f0a81, R1 and R3 exit 1 and R2 exits 0, and at 2eeffd6c all three exit 1
- 2026-12-25T12:21:14Z — keep — decision — README.md and CHANGELOG.md said the playbook was gone; both are corrected here because the merge made them false
- 2026-12-25T12:21:14Z — keep/T1 — done — merge ed230b36: R1, R2 and R3 exit 0; stop_if: not matched
- 2026-12-25T12:51:52Z — keep — decision — the proof set gains the unit proof of cut-unused (the removed command stays unknown), since the high-risk lane requires the unit class

## Validation
- 2026-12-25T12:51:52Z — phase `keep` — verdict: APPROVED — mode: full
  - `test "$(git diff --name-only --no-renames --diff-filter=D 2eeffd6c1b70b89066972e4c2e7494771561870e HEAD | LC_ALL=C sort | git hash-object --stdin)" = a966107403971e528485ac23bb547a601ae1436e` — exit 0
  - `! git grep -n -I -E "zhrn teamwork|teamwork conformance|TeamworkRuntime|src/teamwork" -- . ":!.monows/plans" ":!.monows/research" ":!CHANGELOG.md" ":!evals" ":!cli/tests/fixtures" ":!site"` — exit 0
  - `test -f skills/poteto/playbooks/teamwork.md && grep -q '"teamwork", "slp" | .playbooks/teamwork.md' skills/poteto/SKILL.md && grep '^description:' skills/poteto/SKILL.md | grep -q 'seventeen playbooks.*teamwork or slp' && grep -q '(teamwork.md)' skills/poteto/playbooks/autopilot.md && grep -q '(teamwork.md)' skills/poteto/playbooks/swarm.md && grep -q '^skills/poteto/playbooks/teamwork.md|' scripts/ci/test-notice-pin.sh && bash scripts/ci/test-notice-pin.sh` — exit 0
  - `cd cli && bun test tests/unit/cli.test.ts tests/unit/runtime` — exit 0
  - scope: on target — the merge of #463, the links it needs and the README and CHANGELOG lines it made false
  - proof_classes: output, unit, integration
  - requirements: R1 met (42 files, hash matches) | R2 met | R3 met
  - rollback_point: 4e0f0a81
  - requests: none
  - proof_gaps: the unit proof was run by the coordinator and CI, not by the verifier; the scratch runs of #462 are not run; judge independence is declared, not proven
  - judge: independent
  - judge_model: opus
  - judged_sha: 0470caec0dd539c5839c29a7f4b7d349ba65c227

## Current State and Next Action
- active_phase: keep
- lifecycle_status: in-progress
- blockers: none
- open_items: an independent gate
- exact_next_action: check full: an independent verifier judges the merge
