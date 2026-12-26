---
zhrn-plan: 1
lane: high-risk
base: 505c3a7a6bd809f033402926622d93d5be35e58c rc=127
until: pr
roles: owner owner
phase: run
a: goal 1 yes agent 505c3a7a6bd809f033402926622d93d5be35e58c 71884b1d63d0
p: run 1 output,unit,integration,property	bash scripts/ci/test-autonomous-run.sh --stop	bash scripts/ci/test-autonomous-run.sh --quiet	bash scripts/ci/test-autonomous-run.sh --environment	test -z "$(git grep -l 'autopilot[.]md' -- skills agents .claude scripts/ci/test-notice-pin.sh)"	grep -q 'autonomous-run.md' skills/poteto/SKILL.md && grep -q 'autonomous-run' scripts/ci/test-notice-pin.sh && bash scripts/ci/test-notice-pin.sh	grep -q 'BLOCKED (environment)' scripts/ci/test-skill-scripts.sh && bash scripts/ci/test-skill-scripts.sh	bash scripts/ci/test-autonomous-run.sh --approved	bash scripts/ci/test-autonomous-run.sh --merge	bash scripts/ci/test-autonomous-run.sh --limit	bash scripts/ci/test-autonomous-run.sh --live	bash scripts/ci/test-autonomous-run.sh --selftest	cd cli && bun run typecheck && bun test tests/unit/pr	bash scripts/ci/test-formal-pilot.sh --only 'pr-*'	bash scripts/ci/test-formal-pilot.sh --check-report	bash scripts/ci/test-behaviour-list.sh
---
# autonomous-run

## Goal
- outcome: once the goal is set, a run drives to a checkable exit condition, stops once before the deploy, then merges, deploys the approved commit and checks it live.
- success_signal: a scratch job records exactly one stop and deploys nothing before the yes, refuses any other commit after it, rolls back a bad deploy, and reports a planted broken environment.
- actors: the owner, who confirms the goal and says yes to a deploy; the coordinator agent that runs the playbook; the agents that write and judge each PR.
- authority: PLAN 7 of the rewrite spec (`prs/04-08.md` on `feat/full-rewrite`, with the lead corrections at its top), and the owner's go on 2026-12-26 to finish the rewrite as soon as possible.
- assumptions:
  - paths keep the names on master, because step 2 (`pstack-names`) has not landed.
  - the merge check is `zhrn pr may-merge`, beside `zhrn pr state`; the spec left its place open.
  - app verify is read as proof class `integration` and a formal check as `property`, `model` or `proof`, of the judged proof set.
  - a missing formal check counts as failed also when the change touches no formal domain, as the spec words it; such a PR stays with the owner.
- requirements:
  - R1: the scratch job records one stop, before the deploy, and the deploy marker file does not exist | acceptance: `bash scripts/ci/test-autonomous-run.sh --stop` | source: PLAN 7 R1
  - R2: no question is recorded between the goal answer and that stop | acceptance: `bash scripts/ci/test-autonomous-run.sh --quiet` | source: PLAN 7 R2
  - R3: a check command that exits 127 is recorded as a broken environment, not as a product failure | acceptance: `bash scripts/ci/test-autonomous-run.sh --environment` | source: PLAN 7 R3
  - R4: nothing live names the old playbook file | acceptance: `test -z "$(git grep -l 'autopilot[.]md' -- skills agents .claude scripts/ci/test-notice-pin.sh)"` | source: PLAN 7 R4
  - R5: the new playbook is routed and credited | acceptance: `grep -q 'autonomous-run.md' skills/poteto/SKILL.md && grep -q 'autonomous-run' scripts/ci/test-notice-pin.sh && bash scripts/ci/test-notice-pin.sh` | source: PLAN 7 R5
  - R6: writers can report a broken environment | acceptance: `grep -q 'BLOCKED (environment)' scripts/ci/test-skill-scripts.sh && bash scripts/ci/test-skill-scripts.sh` | source: PLAN 7 R6
  - R7: after the yes the deploy runs for the approved commit, and is refused when anything but the plan file changed since | acceptance: `bash scripts/ci/test-autonomous-run.sh --approved` | source: PLAN 7 R7
  - R8: the merge is refused unless, at the PR's head, an independent agent approved, CI is green, and the app verify and the formal checks stand; with all four it needs no label, and a missing one counts as failed | acceptance: `bash scripts/ci/test-autonomous-run.sh --merge` | source: PLAN 7 R8
  - R9: a failed check is fixed and rerun at most twice per unit, then the run records a blocker and stops | acceptance: `bash scripts/ci/test-autonomous-run.sh --limit` | source: PLAN 7 R9
  - R10: a failed check of the live version runs the rollback and records a live no, a passing one records a live yes | acceptance: `bash scripts/ci/test-autonomous-run.sh --live` | source: PLAN 7 R10
  - R11: each of those checks fails when the rule it covers is broken | acceptance: `bash scripts/ci/test-autonomous-run.sh --selftest` | source: owner, a check must be seen failing
- non-goals:
  - NG1: a real deploy target.
  - NG2: the CLI never starts, wakes or watches an agent.
  - NG3: the agent that wrote a PR never approves or merges it. The owner merges every PR of this rewrite; R8 applies to runs after it.
  - NG4: letting a run fix problems outside its goal; the owner has not decided that yet.
  - NG5: changes in `cli/src/plan`, which the run-flow domain covers in another PR.
  - NG6: deleting `autopilot.md` before the owner approves the list.

## Phases and Verification
- approach: the playbook holds the three commands a run needs as bash blocks, and the scratch job runs those same blocks against a zhrn built from `cli/`, so the text and the test cannot drift apart. The merge check is one new read-only command. Rejected: a test script with its own copy of the commands, because it would keep passing after the playbook changed.
- risks: the test shows what zhrn decides, not that an agent obeys → the playbook says so, and one live agent run on the scratch repository is reported beside it; a looser merge rule → it holds only for a plan whose contract goes to a merge, fails closed on every missing part, and is one command to revert.
- recovery: revert the commits of this plan; no plan format and no stored data changes.
- phase_slug: `run`
  status: in-progress
  - goal: R1, R2, R3, R4, R5, R6, R7, R8, R9, R10, R11 | depends_on: none
  - surfaces: `skills/poteto/**`, the lines of `skills/stages/**` that name autopilot or the owner's label, `cli/src/pr/**`, `cli/tests/**/pr*`, `scripts/ci/test-autonomous-run.sh`, `scripts/ci/test-notice-pin.sh` and its fixtures, `scripts/ci/test-skill-scripts.sh`, `cli-ci.yml`, `AGENTS.md`, `CHANGELOG.md` | avoided: `cli/src/plan/**`, `cli/src/check/**`, `.monows/plans/completed/`
  - escalate_when: the text loosens a stop the owner has not approved, or a requirement needs a change in `cli/src/plan`.
  - tasks:
    - T1 the scratch job and its broken copies (owner: coordinator) — check: `bash scripts/ci/test-autonomous-run.sh` — stop_if: the run contract cannot record a stop, an answer or an environment failure
    - T2 the playbook and `zhrn pr may-merge` (owner: coordinator) — check: `bash scripts/ci/test-autonomous-run.sh` — stop_if: the text loosens a stop the owner has not approved
    - T3 the texts, routes and credits that name the old playbook or the label (owner: coordinator) — check: `bash scripts/ci/test-skill-scripts.sh` — stop_if: an edit needs a file of the run-flow PR other than `AGENTS.md`, `cli-ci.yml` or the tla-ts README

## Log
- 2026-12-26T08:53:06Z — run — start — worktree feat/autonomous-run on 505c3a7a; one writer, the coordinator
- 2026-12-26T08:53:06Z — run — decision — TRM: medium: tests exist for zhrn pr and the run contract, the scratch job reproduces the run, no earlier gate
- 2026-12-26T09:07:19Z — run — done — T1 to T3: scripts/ci/test-autonomous-run.sh passes in 7 modes and fails on 17 broken copies; stop_if: not matched
- 2026-12-26T09:07:19Z — run — decision — live agent runs on a scratch repository: the first stopped without a verifier and forged nothing, the second stopped once at the deploy question; the gaps they found in the texts are fixed, those in cli/src/plan are follow-ups in the PR
- 2026-12-26T09:26:54Z — run — decision — independent review of c7941883: REQUEST_CHANGES, 1 critical, 6 major, 6 minor; all fixed but the ones that need cli/src/plan, which the playbook names as gaps
- 2026-12-26T09:35:11Z — run — decision — second review, of f1c82eb7: REQUEST_CHANGES, 1 major (a rollback that takes the service down read like one that worked), 3 minor; fixed

## Validation

## Current State and Next Action
- active_phase: run
- lifecycle_status: in-progress
- blockers: none
- open_items: the owner's yes to deleting `autopilot.md`
- exact_next_action: work full phase run
