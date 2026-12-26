---
zhrn-plan: 1
lane: high-risk
base: d80008f779508e5935b6fb0e518a5760938eb4b0 rc=0
until: pr
roles: owner owner
phase: domain
a: goal 1 yes agent d80008f779508e5935b6fb0e518a5760938eb4b0 209345810a51
p: domain 1 output,unit,integration,property,model	bash scripts/ci/test-formal-domain.sh --clean run-flow	bash scripts/ci/test-formal-domain.sh --broken run-flow	bash scripts/ci/test-formal-domain.sh --record run-flow	bash scripts/ci/test-formal-pilot.sh --check-report && (cd cli && bun run typecheck && bun test tests/formal tests/unit/plan/policy.test.ts tests/unit/plan/stop.test.ts)
v: domain 1 APPROVED full independent opus 35c9aef38e6273aa9f3f552e92a26018822348d0 e83707f63586
close: 35c9aef38e6273aa9f3f552e92a26018822348d0
---
# Run-flow domain: formal checks for a run from its approvals to its close

## Goal
- outcome: a change to `cli/src/plan` must pass a model of a run until live and property tests on the real verbs, and a copy that closes a plan before the live check is refused.
- success_signal: `test-formal-domain.sh` passes for `run-flow` with `--clean`, `--broken` and `--record`, and `--clean` was seen failing before the domain existed.
- actors: agents that change `zhrn plan`; the owner and the client, whose yes answers a run must respect.
- authority: the zhrn autopilot rewrite spec, PR 4 R10 and T5b; plan `run-contract` R5 and R11; `cli/docs/CONTRACT.md`.
- assumptions: "the approved commit" is the one the last deploy yes and the last accept yes cover, for the Goal as it is now, as `run-contract` R5 and R11 say; this goes as far as a reviewed pull request, since the owner merges.
- requirements:
  - R1: the checks of the `run-flow` domain pass on the real code: a model over the real rules shows that no commit but the approved one is deployed and that nothing closes before the live check, and property tests run the real verbs for the same promises | acceptance: `bash scripts/ci/test-formal-domain.sh --clean run-flow` | source: spec PR 4 R10, R4
  - R2: a scratch copy whose close rule no longer asks for the live yes fails those checks with a violation, not a crash | acceptance: `bash scripts/ci/test-formal-domain.sh --broken run-flow` | source: spec PR 4 R10, R5
  - R3: the policy entry, the verify skill and the rule file name the same globs and checks | acceptance: `bash scripts/ci/test-formal-domain.sh --record run-flow` | source: spec PR 4 R10, R6
  - R4: the triage report names every check, and the unit tests of the run contract pass | acceptance: `bash scripts/ci/test-formal-pilot.sh --check-report && (cd cli && bun run typecheck && bun test tests/formal tests/unit/plan/policy.test.ts tests/unit/plan/stop.test.ts)` | source: `cli/tests/formal/_lib/CONVENTIONS.md`
- non-goals:
  - NG1: any file under `cli/src`; a gap the checks find is reported with a repro, not fixed here.
  - NG2: refusing a verdict on code that changed after the gate, which is PR 8 of the same spec.
  - NG3: enforcing that a deploy asks `may-deploy`, or that an answer comes from the person it names.

## Phases and Verification
- approach: the model takes the answer, approval and close rules from the source at run time and restates only the order in which the verbs ask them; the property tests drive the real verbs through the same steps. What people said and what runs is kept beside the plan in both, never read back from it. Rejected: a hand-written `.tla` of the whole flow, which would stay green when a rule changes; a model of the verbs themselves, which are async and read files.
- risks: the restated order can drift from `verbs.ts` → `flow.fc.ts` runs the real order, and the verify skill names the four functions to compare; a gap in the code could be hidden by a property written to fit → each stricter reading that fails is listed with its repro in `run-flow/TRIAGE.md` and the pull request.
- constraints: `--broken` changes a scratch copy only.
- recovery: revert the commits; deleting the policy entry then needs an owner decision line in a plan.
- seams: `runVerbWith` with its injected dependencies; the exported and local rules of `contract.ts`, `model.ts`, `block.ts` and `verbs.ts` by name.
- phase_slug: `domain`
  status: done
  - goal: R1, R2, R3, R4 | depends_on: none
  - surfaces: `cli/tests/formal/run-flow/**`, `cli/tests/formal/plan-contract/TRIAGE.md`, `cli/tests/formal/plan-verbs/TRIAGE.md`, `.claude/skills/verify-run-flow/**`, `.claude/rules/run-flow.md`, `.monows/proof-policy.json`, `.monows/research/tla-ts/README.md`, `AGENTS.md`, `.github/workflows/cli-ci.yml` | avoided: `cli/src/**`, `cli/tests/formal/_lib/**`, `scripts/**`
  - escalate_when: a promise of `run-contract` R5 or R11 fails on the real code.
  - phase check: `bash scripts/ci/test-formal-domain.sh --clean run-flow` `bash scripts/ci/test-formal-domain.sh --broken run-flow` `bash scripts/ci/test-formal-domain.sh --record run-flow` `bash scripts/ci/test-formal-pilot.sh --check-report && (cd cli && bun run typecheck && bun test tests/formal tests/unit/plan/policy.test.ts tests/unit/plan/stop.test.ts)`

### Order with other pull requests
Once this is on `master`, a plan that changes `cli/src/plan` needs the class `model` and the two commands of this domain. #481 changes those files under a plan that was closed without them, so it goes first.

## Log
- 2026-12-26T08:56:59Z — domain — decision — review of ed41d24d asked for one change: a live no stops may-deploy only until a check passes, so the promise is worded that way and retry-clears-no and version-read-once join the listed gaps; the properties also check exit 4, a crashed check, another plan's file and an edited Goal
- 2026-12-26T09:25:15Z — domain — decision — absorb: guard .monows/proof-policy.json

## Validation
- 2026-12-26T09:25:15Z — phase `domain` — verdict: APPROVED — mode: full
  - `bash scripts/ci/test-formal-domain.sh --clean run-flow` — exit 0
  - `bash scripts/ci/test-formal-domain.sh --broken run-flow` — exit 0
  - `bash scripts/ci/test-formal-domain.sh --record run-flow` — exit 0
  - `bash scripts/ci/test-formal-pilot.sh --check-report && (cd cli && bun run typecheck && bun test tests/formal tests/unit/plan/policy.test.ts tests/unit/plan/stop.test.ts)` — exit 0
  - scope: on target — model, properties, records and CI of one formal domain; nothing under `cli/src`, `cli/tests/formal/_lib` or `scripts`
  - proof_classes: output, unit, integration, property, model
  - requirements: R1 to R4 met
  - rollback_point: d80008f779508e5935b6fb0e518a5760938eb4b0
  - requests: (1) minor, `.claude/skills/verify-run-flow/SKILL.md:47` — a crashed recheck after a new deploy yes, and a failed check whose approval was taken back meanwhile, are not sampled often enough to catch a break; fixed scenarios would (2) minor, `cli/tests/formal/run-flow/flow.props.ts:83,108` — `crossed` never resets, so after a crash or an answer during a check a wrong refusal goes unseen for the rest of that run (3) minor, `.claude/skills/verify-run-flow/SKILL.md:57` — `may-deploy --onto` and a failing version command are not run there; `stop.test.ts` covers them
  - proof_gaps: five gaps in `cli/src/plan` are listed in `cli/tests/formal/run-flow/TRIAGE.md` and not fixed (NG1); the steps of the model are hand-written; judge independence is declared, not proven
  - judge: independent
  - judge_model: opus
  - judged_sha: 35c9aef38e6273aa9f3f552e92a26018822348d0

## Current State and Next Action
- active_phase: none
- lifecycle_status: completed
- blockers: none
- open_items: none
- exact_next_action: none (closed; the PR waits for the owner)
