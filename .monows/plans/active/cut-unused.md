---
zhrn-plan: 1
lane: high-risk
base: c06c047033dbd905b2dca7a28e037e1fd01d5332 rc=1
phase: cut
p: cut 1 output,unit,integration	test "$(git diff --name-only --no-renames --diff-filter=D c06c047033dbd905b2dca7a28e037e1fd01d5332 HEAD | LC_ALL=C sort | git hash-object --stdin)" = f7937c94e22db5a9a5bd41532106272673471c77	! git grep -n -I -i teamwork -- . ":!.monows/plans" ":!.monows/research/poteto-distilled" ":!CHANGELOG.md" ":!evals" ":!cli/tests/fixtures/check" ":!cli/tests/unit/plan/block.test.ts" ":!scripts/ci/fixtures/upstream-ledger" ":!site"	cd cli && bun test tests/unit/cli.test.ts tests/unit/runtime	! git grep -nE "TeamworkRuntime|src/teamwork|zhrn-stub|ZHRN_STUB|kind" -- cli/src/runtime	bash scripts/ci/test-formal-pilot.sh --check-report	! git grep -n -I "sub-lead" -- . ":!.monows/plans" ":!.monows/research" ":!CHANGELOG.md" ":!evals" ":!cli/tests/fixtures" ":!scripts/install-agents.sh" ":!scripts/ci/test-reinstall-all.sh" ":!site"	bash scripts/ci/test-reinstall-all.sh	bash scripts/ci/test-agent-models.sh && ! git grep -nE "judge_profile|judgeProfiles" -- models.json scripts skills agents	grep -q "Never Block on the Human" skills/stages/work/references/work-swarm.md && bash scripts/ci/test-notice-pin.sh	! git grep -nE "L5|Standing Orders|ZHRN_SUPERVISOR_TICK" -- skills/stages skills/poteto	! git grep -nE "ADR [0-9]{4}|branch-management|gh-cli-guide" -- skills cli/docs scripts/ci/plan-invariants.tsv ":!skills/stages/check/references/check-review.md"
p: cut 2 output,unit,integration	test "$(git diff --name-only --no-renames --diff-filter=D 2eeffd6c1b70b89066972e4c2e7494771561870e HEAD | LC_ALL=C sort | git hash-object --stdin)" = a966107403971e528485ac23bb547a601ae1436e	! git grep -n -I -E "zhrn teamwork|teamwork conformance|TeamworkRuntime|src/teamwork" -- . ":!.monows/plans" ":!.monows/research" ":!CHANGELOG.md" ":!evals" ":!cli/tests/fixtures" ":!site"	cd cli && bun test tests/unit/cli.test.ts tests/unit/runtime	! git grep -nE "TeamworkRuntime|src/teamwork|zhrn-stub|ZHRN_STUB|kind" -- cli/src/runtime	bash scripts/ci/test-formal-pilot.sh --check-report	! git grep -n -I "sub-lead" -- . ":!.monows/plans" ":!.monows/research" ":!CHANGELOG.md" ":!evals" ":!cli/tests/fixtures" ":!scripts/install-agents.sh" ":!scripts/ci/test-reinstall-all.sh" ":!site"	bash scripts/ci/test-reinstall-all.sh	bash scripts/ci/test-agent-models.sh && ! git grep -nE "judge_profile|judgeProfiles" -- models.json scripts skills agents	grep -q "Never Block on the Human" skills/stages/work/references/work-swarm.md && bash scripts/ci/test-notice-pin.sh	! git grep -nE "L5|Standing Orders|ZHRN_SUPERVISOR_TICK" -- skills/stages skills/poteto	! git grep -nE "ADR [0-9]{4}|branch-management|gh-cli-guide" -- skills cli/docs scripts/ci/plan-invariants.tsv ":!skills/stages/check/references/check-review.md"	test -f skills/poteto/playbooks/teamwork.md && grep -q '"teamwork", "slp" | .playbooks/teamwork.md' skills/poteto/SKILL.md && grep '^description:' skills/poteto/SKILL.md | grep -q 'seventeen playbooks.*teamwork or slp' && grep -q '(teamwork.md)' skills/poteto/playbooks/autopilot.md && grep -q '(teamwork.md)' skills/poteto/playbooks/swarm.md && grep -q '^skills/poteto/playbooks/teamwork.md|' scripts/ci/test-notice-pin.sh && bash scripts/ci/test-notice-pin.sh && grep -q '^| playbook .teamwork. |' skills/poteto/NOTICE.md
v: cut 1 APPROVED full independent opus b1c4c263a90d749408f5e1f79d98feee3ba7ba08 8d3cdbf2cb09
---
---
status: in-progress
lane: high-risk
---
# Cut unused: remove the teamwork verb but not its playbook, the sub-lead agent, two git guides and one librarian file

## Goal
- outcome: 42 of the 43 unused files the owner approved for removal, and every live mention of them, are gone; the `teamwork` playbook stays, rebuilt on SLP; nothing else behaves differently.
- success_signal: every requirement check fails on c06c0470 or covers a new case, and passes on the branch; the CLI, skill, plan-invariant and formal suites exit 0.
- actors: agents that load these skills; the owner's machine, where the retired agent may still be installed.
- authority: PR 1 of the owner-approved cut list in the full-rewrite research (`prs/01-02-cut-and-names.md`, `prs/cut-list.txt`), with its corrections block; issue #462 for the playbook the owner kept on 2026-12-25.
- requirements:
  - R1: exactly the approved list without `skills/poteto/playbooks/teamwork.md`, 42 files, is deleted | acceptance: `test "$(git diff --name-only --no-renames --diff-filter=D 2eeffd6c1b70b89066972e4c2e7494771561870e HEAD | LC_ALL=C sort | git hash-object --stdin)" = a966107403971e528485ac23bb547a601ae1436e` | source: spec PR 1 R1, issue #462
  - R2: no live file names the removed command, its adapters or its code | acceptance: `! git grep -n -I -E "zhrn teamwork|teamwork conformance|TeamworkRuntime|src/teamwork" -- . ":!.monows/plans" ":!.monows/research" ":!CHANGELOG.md" ":!evals" ":!cli/tests/fixtures" ":!site"` | source: spec PR 1 R2, issue #462
  - R3: the CLI routes and the runtime module keep their tested behavior; `zhrn teamwork` is an unknown command | acceptance: `cd cli && bun test tests/unit/cli.test.ts tests/unit/runtime` | source: spec PR 1 R3
  - R4: the runtime profiles name no deleted adapter and carry no `kind` field | acceptance: `! git grep -nE "TeamworkRuntime|src/teamwork|zhrn-stub|ZHRN_STUB|kind" -- cli/src/runtime` | source: spec PR 1 R4
  - R5: the formal pilot report matches the tracked source files | acceptance: `bash scripts/ci/test-formal-pilot.sh --check-report` | source: spec PR 1 R5
  - R6: no live file names the sub-lead agent, apart from the installer that retires it and its test | acceptance: `! git grep -n -I "sub-lead" -- . ":!.monows/plans" ":!.monows/research" ":!CHANGELOG.md" ":!evals" ":!cli/tests/fixtures" ":!scripts/install-agents.sh" ":!scripts/ci/test-reinstall-all.sh" ":!site"` | source: spec PR 1 R6
  - R7: a reinstall retires an installed harness sub-lead agent, keeps a user agent of the same name, and `--verify` reports a leftover | acceptance: `bash scripts/ci/test-reinstall-all.sh` | source: spec PR 1 R7
  - R8: the agent policy holds without the judge profiles | acceptance: `bash scripts/ci/test-agent-models.sh && ! git grep -nE "judge_profile|judgeProfiles" -- models.json scripts skills agents` | source: spec PR 1 R8
  - R9: the Never Block on the Human rule moves to the swarm brief and NOTICE names its source; each NOTICE fixture fails for its own reason | acceptance: `grep -q "Never Block on the Human" skills/stages/work/references/work-swarm.md && bash scripts/ci/test-notice-pin.sh` | source: spec PR 1 R9
  - R10: trust level L5 and Standing Orders are gone from the stage and poteto skills | acceptance: `! git grep -nE "L5|Standing Orders|ZHRN_SUPERVISOR_TICK" -- skills/stages skills/poteto` | source: spec PR 1 R10
  - R11: no skill or contract text points at a deleted guide or a decision record that is not in the repository | acceptance: `! git grep -nE "ADR [0-9]{4}|branch-management|gh-cli-guide" -- skills cli/docs scripts/ci/plan-invariants.tsv ":!skills/stages/check/references/check-review.md"` | source: spec PR 1 R11
  - R12: the rebuilt `teamwork` playbook, its route, both keywords, its links and its NOTICE rows are present | acceptance: `test -f skills/poteto/playbooks/teamwork.md && grep -q '"teamwork", "slp" | .playbooks/teamwork.md' skills/poteto/SKILL.md && grep '^description:' skills/poteto/SKILL.md | grep -q 'seventeen playbooks.*teamwork or slp' && grep -q '(teamwork.md)' skills/poteto/playbooks/autopilot.md && grep -q '(teamwork.md)' skills/poteto/playbooks/swarm.md && grep -q '^skills/poteto/playbooks/teamwork.md|' scripts/ci/test-notice-pin.sh && bash scripts/ci/test-notice-pin.sh && grep -q '^| playbook .teamwork. |' skills/poteto/NOTICE.md` | source: issue #462, #463
- non-goals:
  - NG1: renames or new verbs; `check-review.md`, `site/`, and the rules in `cli/src/runtime/detect.ts`.
  - NG2: history: completed plans, released CHANGELOG entries, evals, frozen fixtures, dated research.
  - NG3: `judge_profile` parsing in `cli/src/plan/guard.ts`, which a later step owns.
  - NG4: decision-record numbers in code comments and tests.

## Phases and Verification
- approach: one phase, because the deletions and the mentions must land together for the checks to hold. Rejected: one phase per area (the negative checks span all of them).
- risks: a user's own agent named sub-lead is renamed → the installer retires only a file with the harness description, and a case covers it; a cited upstream commit leaves NOTICE → the ledger self-test runs.
- seams: existing: `bun test`, `test-reinstall-all.sh`, `test-notice-pin.sh`, `test-agent-models.sh`, `test-formal-pilot.sh`. New: `install-agents.sh --retired`, a read-only list that `reinstall-all.sh` uses.
- constraints: AGENTS.md, README.md and CHANGELOG.md are edited by the coordinator; R6 passes only after those two sub-lead mentions are gone.
- recovery: revert the branch's commits; a retired agent file is renamed, never deleted.
- phase_slug: `cut`
  status: done
  - goal: R1, R2, R3, R4, R5, R6, R7, R8, R9, R10, R11, R12 | depends_on: none
  - surfaces: `cli/src/{cli,cli-installer}.ts`, `cli/src/runtime/`, `cli/src/teamwork/`, `cli/docs/CONTRACT.md`, `cli/tests/`, `skills/`, `agents/`, `models.json`, `scripts/` | avoided: `cli/src/{plan,check,paths}/`, `.github/`, `.monows/plans/completed/`
  - escalate_when: a deleted file turns out to be loaded by something outside the list.
  - wave 1:
    - T1 remove the teamwork verb and its runtime traces (owner: cut worker, writes `cli/`, `.monows/research/tla-ts/README.md` only) — output: R3, R4, R5 pass — check: `cd cli && bun test tests/unit/cli.test.ts tests/unit/runtime` — stop_if: a module outside `cli/src/teamwork` needs it
    - T2 remove the teamwork playbook, L5 and Standing Orders (owner: cut worker, writes `skills/poteto/`, `skills/stages/`, the NOTICE test and its fixtures only) — output: R9, R10 pass — check: `grep -q "Never Block on the Human" skills/stages/work/references/work-swarm.md && bash scripts/ci/test-notice-pin.sh` — stop_if: a commit the upstream ledger cites would leave NOTICE
    - T3 remove the two git guides and the librarian examples (owner: cut worker, writes `skills/tools/`, `.claude/skills/verify-zhrn/`, `.monows/PROJECT.md` only) — output: R11 passes — check: `! git grep -nE "ADR [0-9]{4}|branch-management|gh-cli-guide" -- skills cli/docs scripts/ci/plan-invariants.tsv ":!skills/stages/check/references/check-review.md"` — stop_if: a live link still needs a guide
    - T4 remove the sub-lead agent and the judge profiles; retire installed copies (owner: cut worker, writes `agents/`, `models.json`, `scripts/`, the two skill references that name them only) — output: R7, R8 pass — check: `bash scripts/ci/test-reinstall-all.sh` — stop_if: a user's own agent would be renamed
  - wave 2:
    - T5 edit the held files (owner: coordinator, writes AGENTS.md, README.md, CHANGELOG.md only) — output: R2, R6 pass — check: `! git grep -n -I "sub-lead" -- . ":!.monows/plans" ":!.monows/research" ":!CHANGELOG.md" ":!evals" ":!cli/tests/fixtures" ":!scripts/install-agents.sh" ":!scripts/ci/test-reinstall-all.sh" ":!site"` — stop_if: none
  - phase check: the proof commands in the last `p:` line above

## Log
- 2026-12-24T14:22:13Z — cut — start — T1 to T4 done by one worker; T5 is a patch for the coordinator
- 2026-12-24T14:22:13Z — cut — decision — narrow removed from the NOTICE kinds, since only the sub-lead row used it; the 2f87c85 row now reads adopt, since no multi-day program playbook is left
- 2026-12-24T14:22:13Z — cut/T1 — done — teamwork verb and runtime traces removed; R3, R4, R5 exit 0
- 2026-12-24T14:22:14Z — cut/T2 — done — teamwork playbook, L5 and Standing Orders removed; R9, R10 exit 0
- 2026-12-24T14:22:14Z — cut/T3 — done — git guides and librarian examples removed; R11 exit 0
- 2026-12-24T14:22:14Z — cut/T4 — done — sub-lead and judge profiles removed, installed copies retired; R7, R8 exit 0
- 2026-12-25T12:56:23Z — cut — decision — narrow removed is history: the playbook the owner kept is back, so the 2f87c85 row reads adapt again
- 2026-12-25T12:56:23Z — cut — decision — T5 done by the coordinator: AGENTS.md, README.md and CHANGELOG.md
- 2026-12-25T12:56:23Z — cut — decision — moved onto feat/released-latency (4b5300f7) before publishing; only cli.test.ts needed a change, and the teamwork row of its release-build test went
- 2026-12-25T12:56:23Z — cut — decision — the owner keeps the teamwork playbook (issue 462): merged refactor/teamwork-slp, R1 and R2 narrowed, R12 added; this replaces the first gate at 6052bacd and the separate plan keep-teamwork-playbook of #465, whose checks could not hold beside the old R1 and R2 over the PR range
- 2026-12-25T12:56:23Z — cut — decision — verifier APPROVED c06c0470..6fc3fb32 before the playbook came back, and another verifier APPROVED the merge at 0470caec
- 2026-12-25T12:56:23Z — cut — decision — follow-up, not blocking: install-agents.sh matches the harness description on any line, so a user sub-lead.md that quotes it would be renamed too
- 2026-12-25T13:01:06Z — cut — decision — R1 now counts from 2eeffd6c, the same 42 files and hash as from c06c0470; R2 is case-sensitive and skips research and test fixtures, and no live match is hidden today

## Validation
- 2026-12-25T13:01:06Z — phase `cut` — verdict: APPROVED — mode: full
  - `test "$(git diff --name-only --no-renames --diff-filter=D 2eeffd6c1b70b89066972e4c2e7494771561870e HEAD | LC_ALL=C sort | git hash-object --stdin)" = a966107403971e528485ac23bb547a601ae1436e` — exit 0
  - `! git grep -n -I -E "zhrn teamwork|teamwork conformance|TeamworkRuntime|src/teamwork" -- . ":!.monows/plans" ":!.monows/research" ":!CHANGELOG.md" ":!evals" ":!cli/tests/fixtures" ":!site"` — exit 0
  - `cd cli && bun test tests/unit/cli.test.ts tests/unit/runtime` — exit 0
  - `! git grep -nE "TeamworkRuntime|src/teamwork|zhrn-stub|ZHRN_STUB|kind" -- cli/src/runtime` — exit 0
  - `bash scripts/ci/test-formal-pilot.sh --check-report` — exit 0
  - `! git grep -n -I "sub-lead" -- . ":!.monows/plans" ":!.monows/research" ":!CHANGELOG.md" ":!evals" ":!cli/tests/fixtures" ":!scripts/install-agents.sh" ":!scripts/ci/test-reinstall-all.sh" ":!site"` — exit 0
  - `bash scripts/ci/test-reinstall-all.sh` — exit 0
  - `bash scripts/ci/test-agent-models.sh && ! git grep -nE "judge_profile|judgeProfiles" -- models.json scripts skills agents` — exit 0
  - `grep -q "Never Block on the Human" skills/stages/work/references/work-swarm.md && bash scripts/ci/test-notice-pin.sh` — exit 0
  - `! git grep -nE "L5|Standing Orders|ZHRN_SUPERVISOR_TICK" -- skills/stages skills/poteto` — exit 0
  - `! git grep -nE "ADR [0-9]{4}|branch-management|gh-cli-guide" -- skills cli/docs scripts/ci/plan-invariants.tsv ":!skills/stages/check/references/check-review.md"` — exit 0
  - `test -f skills/poteto/playbooks/teamwork.md && grep -q '"teamwork", "slp" | .playbooks/teamwork.md' skills/poteto/SKILL.md && grep '^description:' skills/poteto/SKILL.md | grep -q 'seventeen playbooks.*teamwork or slp' && grep -q '(teamwork.md)' skills/poteto/playbooks/autopilot.md && grep -q '(teamwork.md)' skills/poteto/playbooks/swarm.md && grep -q '^skills/poteto/playbooks/teamwork.md|' scripts/ci/test-notice-pin.sh && bash scripts/ci/test-notice-pin.sh && grep -q '^| playbook .teamwork. |' skills/poteto/NOTICE.md` — exit 0
  - scope: on target — the 42 listed files, the live mentions of them, and the playbook #462 keeps
  - proof_classes: output, unit, integration
  - requirements: R1 to R12 met
  - rollback_point: 4b5300f7
  - requests: F1 minor plan R2 is case-sensitive and skips research and fixtures | F2 minor R1 base moved (logged) | F3 minor R2 names no adapter (R4 covers cli/src/runtime)
  - proof_gaps: the full unit suite and the linux_amd64 smoke test run only in CI; judge independence is declared, not proven
  - judge: independent
  - judge_model: opus
  - judged_sha: b1c4c263a90d749408f5e1f79d98feee3ba7ba08

## Current State and Next Action
- active_phase: cut
- lifecycle_status: in-progress
- blockers: none
- open_items: close the plan
- exact_next_action: zhrn plan close --plan cut-unused
