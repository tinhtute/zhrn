---
zhrn-plan: 1
lane: high-risk
base: a2b84ab29074dfef536f2f7e27ae5d5262211acc rc=0
until: merged
roles: owner owner
phase: steps
a: goal 1 yes agent a2b84ab29074dfef536f2f7e27ae5d5262211acc 3ce47bbe8485
p: steps 1 output,unit,integration,property,model	bash scripts/ci/test-skill-scripts.sh	cd cli && bun test tests/unit/plan/checked-on.test.ts	bash scripts/ci/test-agent-models.sh	jq -e 'length > 0 and all(.[]; .confidence != "high" or .state == "fixed" or .state == "kept by owner")' .monows/research/audits/findings.json	bash scripts/ci/test-behaviour-list.sh	bash scripts/ci/test-notice-pin.sh && bash scripts/ci/test-autonomous-run.sh	bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only run-flow --only 'plan-*'	bun cli/src/cli.ts check formal --expect violation --violation-exit 10 -- bun --bun cli/tests/formal/run-flow/flow_broken.fc.ts
p: steps 2 output,unit,integration,property,model	bash scripts/ci/test-skill-scripts.sh	cd cli && bun test tests/unit/plan/checked-on.test.ts	bash scripts/ci/test-agent-models.sh	jq -e 'length > 0 and all(.[]; .confidence != "high" or .state == "fixed" or .state == "kept by owner")' .monows/research/audits/findings.json	bash scripts/ci/test-behaviour-list.sh	bash scripts/ci/test-notice-pin.sh && bash scripts/ci/test-autonomous-run.sh	bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only run-flow --only 'plan-*'	bun cli/src/cli.ts check formal --expect violation --violation-exit 10 -- bun --bun cli/tests/formal/run-flow/flow_broken.fc.ts	bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only 'installer-*' --only transaction-plan --only projection-documents	bun cli/src/cli.ts check formal --expect violation --violation-exit 10 -- bun --bun cli/tests/formal/installer-uninstall/roundtrip_broken.fc.ts	bun cli/src/cli.ts check formal --source cli/src/transaction/plan.ts --synced 3adff53449520c2c3f3fe9f087b1ed8b520b27fe873164eeb4d3b6b6725abc36 --expect pass -- bash scripts/ci/test-formal-pilot.sh --only transaction-plan
v: steps 1 APPROVED full independent opus e696d35eb9f21bcfb7bda98fb9657d9ca9063003 5b7843f4998e
close: e696d35eb9f21bcfb7bda98fb9657d9ca9063003
---
# principles-in-steps

## Goal
- outcome: each pstack principle zhrn keeps sits in the one step it decides, every plan says what can run at once and what agents took before, and a newer judge model triggers a reminder to audit the instructions.
- success_signal: the text check finds each kept principle exactly once, and a gate that names a newer model version prints the reminder with the same exit code.
- actors: the owner; every agent that follows a skill or writes a plan.
- authority: `.monows/research/zhrn-autopilot-fde/prs/04-08.md` PR 5 on branch `feat/full-rewrite`; the owner, 2026-12-27, asked whether to add `checkedOn`: "Thêm checkedOn"; and agreed that this PR merges once an independent reviewer approves and CI is green.
- assumptions:
  - "Never Block on the Human" already has its name in `work-swarm.md`, so it stays there instead of getting a second one in `work-full.md`.
  - `checkedOn` is keyed by model family, because the reminder compares versions of one family.
- requirements:
  - R1: each of the 22 kept principles is named once in its step, and NOTICE says why the other 2 are left out | acceptance: `bash scripts/ci/test-skill-scripts.sh` | source: PR 5 R1
  - R2: both plan templates carry the tasks that run at once, the files per owner and the agent time | acceptance: `bash scripts/ci/test-skill-scripts.sh` | source: PR 5 R2
  - R3: `agent-time.py` gives p50, p90 and run count per role from this project's logs only, no task text, and no number under 5 runs | acceptance: `bash scripts/ci/test-skill-scripts.sh` | source: PR 5 R3
  - R4: `gate --judge-model` reminds for a newer version of the family, is silent otherwise, and keeps its exit code | acceptance: `cd cli && bun test tests/unit/plan/checked-on.test.ts` | source: PR 5 R4
  - R5: `models.json` holds a checked version for every family of its tiers | acceptance: `bash scripts/ci/test-agent-models.sh` | source: PR 5 R5
  - R6: the audit of the instructions on those versions has no open high-confidence finding | acceptance: `jq -e 'length > 0 and all(.[]; .confidence != "high" or .state == "fixed" or .state == "kept by owner")' .monows/research/audits/findings.json` | source: PR 5 R6
- non-goals:
  - NG1: no copied principle files and no index of principles.
  - NG2: agent time is never sent anywhere and never gates a plan.
  - NG3: the reminder never blocks and never runs an audit.

## Phases and Verification
- approach: a name in front of the sentence that already does the job, and one short function after the verdict is written. Rejected: a principles file, because nobody reads it at the step that needs it.
- at once: none; files: writer → all.
- agent time: general-purpose, too few runs before this plan.
- risks: the text checks prove the wording, not that an agent follows it; the reminder reads `models.json` of the working tree, and any doubt there is silence.
- recovery: revert the commit.
- phase_slug: `steps`
  - goal: R1, R2, R3, R4, R5, R6 | depends_on: none
  - surfaces: `skills/**`, `agents/verifier.md`, `models.json`, `cli/src/plan/verbs.ts`, its test, `scripts/ci/test-{skill-scripts,agent-models}.sh`, the audit's stale records, `CHANGELOG.md` | avoided: `cli/src/plan/guard.ts`
  - escalate_when: an audit finding asks for a looser stop.
  - tasks:
    - T1 the names, the templates, the script, the reminder and the audit's fixes (owner: writer) — check: `bash scripts/ci/test-skill-scripts.sh` — stop_if: the reminder changes an exit code

## Log
- 2026-12-27T04:23:28Z — steps — decision — an agent audited the instructions changed since 8e6b5350 for the four versions in checkedOn: 7 findings, 6 fixed. A5 stays open: its fix loosens the review gate of the lock, so the owner decides.
- 2026-12-27T04:42:10Z — steps — decision — the audit's fix of a stale installer record brings the formal domain installer in, so its three checks joined the proofs.
- 2026-12-27T04:42:10Z — steps — decision — left open, minor, from the second review: agent-time.py misses an agent logged under the main checkout that ran in a sibling worktree, and a deeply nested meta file still stops it; and, already on master, the skills ask for a full check on the final phase only while zhrn plan close wants one on every phase of a high-risk plan.

## Validation
- 2026-12-27T04:44:06Z — phase `steps` — verdict: APPROVED — mode: full
  - `bash scripts/ci/test-skill-scripts.sh` — exit 0
  - `cd cli && bun test tests/unit/plan/checked-on.test.ts` — exit 0
  - `bash scripts/ci/test-agent-models.sh` — exit 0
  - `jq -e 'length > 0 and all(.[]; .confidence != "high" or .state == "fixed" or .state == "kept by owner")' .monows/research/audits/findings.json` — exit 0
  - `bash scripts/ci/test-behaviour-list.sh` — exit 0
  - `bash scripts/ci/test-notice-pin.sh && bash scripts/ci/test-autonomous-run.sh` — exit 0
  - `bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only run-flow --only 'plan-*'` — exit 0
  - `bun cli/src/cli.ts check formal --expect violation --violation-exit 10 -- bun --bun cli/tests/formal/run-flow/flow_broken.fc.ts` — exit 0
  - `bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only 'installer-*' --only transaction-plan --only projection-documents` — exit 0
  - `bun cli/src/cli.ts check formal --expect violation --violation-exit 10 -- bun --bun cli/tests/formal/installer-uninstall/roundtrip_broken.fc.ts` — exit 0
  - `bun cli/src/cli.ts check formal --source cli/src/transaction/plan.ts --synced 3adff53449520c2c3f3fe9f087b1ed8b520b27fe873164eeb4d3b6b6725abc36 --expect pass -- bash scripts/ci/test-formal-pilot.sh --only transaction-plan` — exit 0
  - proof_classes: output, unit, integration, property, model
  - judge: independent
  - judge_model: opus
  - judged_sha: e696d35eb9f21bcfb7bda98fb9657d9ca9063003
  - first round on b976daa6: REQUEST_CHANGES, six findings, all fixed; APPROVED on 30f46809 and again on e696d35e, where the installer checks joined the proofs
  - requirements: R1 to R6 met
  - rollback_point: a2b84ab29074dfef536f2f7e27ae5d5262211acc
