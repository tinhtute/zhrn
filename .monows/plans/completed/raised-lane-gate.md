---
zhrn-plan: 1
lane: high-risk
base: 75833dc77129a66f1c20c577d37ae9615f8ad94d rc=0
until: pr
roles: owner owner
phase: raise
a: goal 1 yes agent 75833dc77129a66f1c20c577d37ae9615f8ad94d 5d907ee2851b
p: raise 1 output,unit,integration,property,model	cd cli && bun test tests/unit/plan/raised-lane.test.ts	bash scripts/ci/test-behaviour-list.sh	bash scripts/ci/test-plan-guard.sh	bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only run-flow --only 'plan-*'	bun cli/src/cli.ts check formal --expect violation --violation-exit 10 -- bun --bun cli/tests/formal/run-flow/flow_broken.fc.ts
a: goal 2 yes agent 2a3f6874e8f1f0caa67ae20cf5601f9984486aed 2e9aa1ee6ab8
v: raise 1 APPROVED full independent opus 977b6029077af77188824b00d70a0ef6b789a9c2 f8191cd9020e
close: 977b6029077af77188824b00d70a0ef6b789a9c2
---
# raised-lane-gate

## Goal
- outcome: on a branch that changes a high-risk path, a plan that names a lower lane is never told to judge itself, and `gate` refuses such a verdict before it is written.
- success_signal: with `- High-risk paths: core/**` and a changed `core/a`, `zhrn plan next` names an independent judge and `gate --judge same-session` is refused with the path; without the change both work as before.
- actors: the owner, who asked for it; the writer; an independent verifier.
- authority: the owner, 2026-12-27, asked whether this gap gets its own PR or goes into step 8: "Gộp vào bước 8". Step 8 (#488) had merged, so this PR follows it. The answer says nothing about merging this PR, so the run ends at the pull request.
- assumptions:
  - an independent verdict in another mode than full stays the guard's to refuse: the gap is about an agent that judges itself.
- requirements:
  - R1: `gate` refuses a same-session verdict and leaves the plan as it was, when a committed, staged, renamed-away or built-in high-risk path raises the lane | acceptance: `cd cli && bun test tests/unit/plan/raised-lane.test.ts` | source: `cli/tests/formal/run-flow/TRIAGE.md`, raised-lane-gate
  - R2: `next` suggests the judge the guard asks for | acceptance: `cd cli && bun test tests/unit/plan/raised-lane.test.ts` | source: the same
  - R3: an exempt path, an independent judge and a repository without a default branch are not refused by the new rule, and the guard keeps its answers | acceptance: `bash scripts/ci/test-behaviour-list.sh` | source: the owner's rule that a rewrite keeps every recorded answer
- non-goals:
  - NG1: no change to what the guard refuses, except for committed paths it missed: the old name of a file renamed since the fork, a name git prints quoted, and paths outside the current folder under `diff.relative`.
  - NG2: a verdict written before the high-risk path arrived is still found by the guard only, and so is a change that is not staged yet.

## Phases and Verification
- approach: one function in `guard.ts` finds the raising path; the guard, `gate` and `next` share it. Rejected: a second reader in `verbs.ts`, because the two would drift apart again.
- risks: `next` and `gate` load the guard and ask git → only for a same-session verdict on a lower lane; `bench-plan-latency.sh` measures a high-risk plan only, so timed by hand on a normal lane: `next` 32 ms against 23 ms before.
- recovery: revert the commit.
- phase_slug: `raise`
  - goal: R1, R2, R3 | depends_on: none
  - surfaces: `cli/src/plan/{guard,verbs}.ts`, their tests and models, `cli/tests/replay/commands.ts`, the records that name the gap, `CHANGELOG.md` | avoided: `.monows/plans/completed/`
  - escalate_when: the guard and `gate` disagree on the lane of the same branch.
  - tasks:
    - T1 the shared path and the two verbs (owner: writer) — check: `cd cli && bun test tests/unit/plan/raised-lane.test.ts` — stop_if: a plan on a low-risk branch is refused

## Log

## Validation
- 2026-12-27T02:12:48Z — phase `raise` — verdict: APPROVED — mode: full
  - `cd cli && bun test tests/unit/plan/raised-lane.test.ts` — exit 0
  - `bash scripts/ci/test-behaviour-list.sh` — exit 0
  - `bash scripts/ci/test-plan-guard.sh` — exit 0
  - `bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only run-flow --only 'plan-*'` — exit 0
  - `bun cli/src/cli.ts check formal --expect violation --violation-exit 10 -- bun --bun cli/tests/formal/run-flow/flow_broken.fc.ts` — exit 0
  - proof_classes: output, unit, integration, property, model
  - judge: independent
  - judge_model: opus
  - judged_sha: 977b6029077af77188824b00d70a0ef6b789a9c2
  - first round on 2a3f6874: REQUEST_CHANGES, four findings, all fixed
  - requirements: R1 to R3 met
  - rollback_point: 75833dc77129a66f1c20c577d37ae9615f8ad94d
