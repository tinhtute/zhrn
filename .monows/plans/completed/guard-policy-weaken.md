---
zhrn-plan: 1
lane: high-risk
base: 507a65e552b2140441ec6e9a48f0768d57d50c2d rc=0
until: merged
roles: owner owner
phase: guard
a: goal 1 yes agent 507a65e552b2140441ec6e9a48f0768d57d50c2d f6435a88daab
p: guard 1 output,unit,integration,model	cd cli && bun test tests/unit/plan/policy.test.ts tests/unit/plan/covered.test.ts	bash scripts/ci/test-behaviour-list.sh	bash scripts/ci/test-plan-guard.sh	bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only run-flow --only 'plan-*'	bun cli/src/cli.ts check formal --expect violation --violation-exit 10 -- bun --bun cli/tests/formal/run-flow/flow_broken.fc.ts
v: guard 1 APPROVED full independent opus 7250ee7c9b6e9a9f1f68acdb02ddfe80adbdbf99 3340e2cf4f5d
close: 7250ee7c9b6e9a9f1f68acdb02ddfe80adbdbf99
---
# guard-policy-weaken

## Goal
- outcome: `zhrn plan guard` refuses a commit that empties or deletes `.monows/proof-policy.json`, or drops a domain from it, also when the old file holds a glob the matcher now refuses, such as `@(a|b)`.
- success_signal: on such a base, each of those commits is refused with `POLICY WEAKEN` and the owner's line lets it through; the code before this change accepted all of them.
- actors: the owner, who alone lets a domain go; agents that change the proof policy; CI, which runs the guard on every PR.
- authority: the owner, 2026-12-28, asked for this fix as one PR and agreed that it merges once an independent reviewer approves and CI is green.
- assumptions:
  - replacing the refused glob itself needs no owner line: the CHANGELOG already tells everyone to replace it, and until then no gate passes.
- requirements:
  - R1: with a refused glob anywhere in the old policy, losing a domain, its class, a check or a readable glob needs the owner's line | acceptance: `cd cli && bun test tests/unit/plan/policy.test.ts tests/unit/plan/covered.test.ts` | source: owner request 2026-12-28
  - R2: a repair that only replaces the refused glob passes, a policy with a refused glob still does not parse for a gate, and recorded answers stay | acceptance: `cd cli && bun test tests/unit/plan/policy.test.ts tests/unit/plan/covered.test.ts`, `bash scripts/ci/test-behaviour-list.sh`, `bash scripts/ci/test-plan-guard.sh` | source: owner request 2026-12-28
  - R3: the run-flow checks still pass, and still fail on the broken copy | acceptance: `bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only run-flow --only 'plan-*'`, `bun cli/src/cli.ts check formal --expect violation --violation-exit 10 -- bun --bun cli/tests/formal/run-flow/flow_broken.fc.ts` | source: `.monows/proof-policy.json`
- non-goals:
  - NG1: judging whether the new globs cover the same files as the refused one.
  - NG2: the two minor glob faults found by the same trial (`zhrn check risk` naming a glob, `[@(a-[:digit:]b`).

## Phases and Verification
- approach: when the guard reads the old policy to compare it, it leaves out only the globs the matcher refuses and keeps their domains. Rejected: refusing every change of such a file without an owner line, because the repair the CHANGELOG asks for would need one.
- at once: none; files: writer → all.
- agent time: general-purpose, p50 22 min over 7 runs.
- risks: the lenient read reaches a gate or a matcher → it is a parameter only `policyWeakening` passes, and the default stays strict; a repair gets stuck → test for a replacement without a line.
- recovery: revert the commit.
- phase_slug: `guard`
  - goal: R1, R2, R3 | depends_on: none
  - surfaces: `cli/src/plan/policy.ts`, `cli/src/plan/guard.ts`, `cli/tests/unit/plan/policy.test.ts`, `CHANGELOG.md`
  - escalate_when: a policy that parses today would be judged differently.
  - tasks:
    - T1 compare domains also when a base glob is refused (owner: writer) — check: `cd cli && bun test tests/unit/plan/policy.test.ts` — stop_if: a gate accepts a policy it refused before

## Log

## Validation
