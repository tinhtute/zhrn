---
zhrn-plan: 1
lane: high-risk
base: b9cf73651c6cbb94f8e74f5eb5a7d02750fc5568 rc=1
until: pr
roles: owner owner
phase: rules
a: goal 1 yes agent b9cf73651c6cbb94f8e74f5eb5a7d02750fc5568 b3bf1bfd0db0
p: rules 1 output,unit,integration,property,model	cd cli && bun test tests/unit/plan/deploy-yes.test.ts	cd cli && bun run typecheck && bun test tests/formal tests/unit/plan/stop.test.ts tests/unit/plan/contract.test.ts tests/unit/plan/contract-rules.test.ts tests/unit/plan/contract-guard.test.ts tests/unit/plan/refusals.test.ts tests/unit/plan/lock.test.ts tests/unit/plan/merge.test.ts	bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only run-flow --only 'plan-*'	bun cli/src/cli.ts check formal --expect violation --violation-exit 10 -- bun --bun cli/tests/formal/run-flow/flow_broken.fc.ts	bash scripts/ci/test-formal-domain.sh --broken run-flow	bash scripts/ci/test-formal-domain.sh --record run-flow	bash scripts/ci/test-autonomous-run.sh	bash scripts/ci/test-autonomous-run.sh --selftest	cd cli && bun tests/replay/plan-history.ts	bash scripts/ci/test-plan-consumer.sh
a: goal 2 yes agent 648fffed7028849476a39a6c572f01dde439c2b5 818f4308772c
v: rules 1 APPROVED full independent opus 326448c710d3f5fd7712c9a3451759c08dfc990b f3ca4a4bfdc1
close: 326448c710d3f5fd7712c9a3451759c08dfc990b
---
# One deploy yes, one deploy

## Goal
- outcome: a run until live goes no further than its answers: one deploy yes lets one deploy go, of a plan whose phases are all judged, and the plan closes only on a live check that came after it, passed without a retry and saw the same version before and after.
- success_signal: each of the seven gaps below has a test that failed on master at b9cf7365 and passes now, and the model of the run holds the stricter promises on every order of steps.
- actors: agents that run `zhrn plan`; the owner and the client, whose answers a run must respect; the guard, which shares the close rule.
- authority: the owner's yes of 2026-12-26 to fix the gaps that `run-flow-domain` and `autonomous-run` listed, in one pull request that waits for the owner to look at it; `handoff.md` § Runs Until Live.
- assumptions: 0.50.0 is not published, so the block may gain one more answer word without a new format version; the deploy that `may-deploy --start` lets go is recorded before it runs, because a session can die in the middle of a deploy; `stale-gate` stays with step 8 of the rewrite; the owner merges.
- requirements:
  - R1: after a live yes, `may-deploy` refuses another deploy until a new deploy yes, and `close` and the guard refuse a plan with no live check after the last deploy yes; a failed live check stands until a new deploy yes, and no retry runs before it; a live yes needs the same version before and after the check; `may-deploy` and `answer live` refuse while a phase is not judged; `gate` refuses a verdict by the author in mode full and on a high-risk plan, which the guard refuses for good; `zhrn plan` prints no answer for a person that nobody typed; `may-deploy --start` records the deploy, and a second one on the same yes is refused | acceptance: `cd cli && bun test tests/unit/plan/deploy-yes.test.ts` | source: the gaps redeploy-unchecked, retry-clears-no, version-read-once and gate-not-asked of `run-flow-domain`, and the three of `autonomous-run`
  - R2: the run-contract rules that no gap names still hold | acceptance: `cd cli && bun run typecheck && bun test tests/formal tests/unit/plan/stop.test.ts tests/unit/plan/contract.test.ts tests/unit/plan/contract-rules.test.ts tests/unit/plan/contract-guard.test.ts tests/unit/plan/refusals.test.ts tests/unit/plan/lock.test.ts tests/unit/plan/merge.test.ts` | source: `run-contract` R5, R9, R11
  - R3: the model and the property tests of the run hold the stricter promises, and a broken copy of each new rule fails them | acceptance: `bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only run-flow --only 'plan-*'` and `bun cli/src/cli.ts check formal --expect violation --violation-exit 10 -- bun --bun cli/tests/formal/run-flow/flow_broken.fc.ts` and `bash scripts/ci/test-formal-domain.sh --broken run-flow` and `bash scripts/ci/test-formal-domain.sh --record run-flow` | source: `.monows/proof-policy.json`, `run-flow/TRIAGE.md`
  - R4: the blocks of the `autonomous-run` playbook use the new rules: a deploy that fails is not tried again on the same yes, also when nobody reads the text | acceptance: `bash scripts/ci/test-autonomous-run.sh` and `bash scripts/ci/test-autonomous-run.sh --selftest` | source: `autonomous-run`
  - R5: every plan in the history of this repository gets the answer it got before | acceptance: `cd cli && bun tests/replay/plan-history.ts` | source: `run-contract` R7
  - R6: a run in a throwaway repository goes from draft to closed under the new rules | acceptance: `bash scripts/ci/test-plan-consumer.sh` | source: `run-contract` R10
- non-goals:
  - NG1: `stale-gate`, code that changed after the last gate (step 8).
  - NG2: proving who typed an answer, or stopping a deploy that never asks `may-deploy --start`.
  - NG3: a release.

## Phases and Verification
- approach: an `a: deploying` line, written by `may-deploy --start`, is the one new fact; every rule then reads what came last after the last deploy yes. Rejected: a live no written before the deploy, because a failed check and a started deploy would look the same and one of them allows a check; a Log entry, because the guard does not protect it; letting every `may-deploy` record, because the merge step asks it too.
- risks: a check that crashes or cannot run now costs the owner a second yes → it fails closed, and the playbook rolls back in that case already; a zhrn older than this branch refuses the new line → 0.50.0 is the first to know `a:` lines at all.
- constraints: every existing block keeps its bytes; a refusal stays one line of 160 bytes with one zhrn, git or chmod command.
- recovery: revert the commits; no plan in this repository runs until live.
- seams: `sinceDeploy` in `model.ts`, read by `closeProblem` and the verbs.
- phase_slug: `rules`
  status: done
  - goal: R1, R2, R3, R4, R5, R6 | depends_on: none
  - surfaces: `cli/src/plan/**`, `cli/tests/unit/plan/**`, `cli/tests/formal/{run-flow,plan-*}/**`, `cli/tests/replay/**`, `scripts/ci/test-autonomous-run.sh`, `scripts/ci/test-plan-consumer.sh`, `skills/poteto/playbooks/autonomous-run.md`, `skills/stages/handoff/references/handoff.md`, `cli/docs/CONTRACT.md`, `CHANGELOG.md`, `.claude/skills/verify-run-flow/SKILL.md` | avoided: `.monows/proof-policy.json`, `cli/src/pr/**`, `cli/tests/formal/_lib/**`
  - escalate_when: an old plan gets another answer, or an old block other bytes.

## Log
- 2026-12-26T11:03:44Z — rules — decision — review of 648fffed asked for changes: a broken variant no longer matched the code, the recheck under the lock had no test, and gate still takes an author's verdict on a path that raises the lane; the first two are fixed, the third is listed as open and R1 says so
- 2026-12-26T12:01:24Z — rules — decision — second review of 63c3c041 approved with four remarks on texts, settled in 326448c7, which a third pass approved; left as it is: step 7 of autonomous-run does not say to wait for a merge that deploys by itself
- 2026-12-26T12:01:24Z — rules — decision — absorb: guard .monows/proof-policy.json

## Validation
- 2026-12-26T12:01:18Z — phase `rules` — verdict: APPROVED — mode: full
  - `cd cli && bun test tests/unit/plan/deploy-yes.test.ts` — exit 0
  - `cd cli && bun run typecheck && bun test tests/formal tests/unit/plan/stop.test.ts tests/unit/plan/contract.test.ts tests/unit/plan/contract-rules.test.ts tests/unit/plan/contract-guard.test.ts tests/unit/plan/refusals.test.ts tests/unit/plan/lock.test.ts tests/unit/plan/merge.test.ts` — exit 0
  - `bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only run-flow --only 'plan-*'` — exit 0
  - `bun cli/src/cli.ts check formal --expect violation --violation-exit 10 -- bun --bun cli/tests/formal/run-flow/flow_broken.fc.ts` — exit 0
  - `bash scripts/ci/test-formal-domain.sh --broken run-flow` — exit 0
  - `bash scripts/ci/test-formal-domain.sh --record run-flow` — exit 0
  - `bash scripts/ci/test-autonomous-run.sh` — exit 0
  - `bash scripts/ci/test-autonomous-run.sh --selftest` — exit 0
  - `cd cli && bun tests/replay/plan-history.ts` — exit 0
  - `bash scripts/ci/test-plan-consumer.sh` — exit 0
  - scope: on target — `cli/src/plan`, its tests, models and records, two scripts, the playbook, the handoff and contract texts
  - proof_classes: output, unit, integration, property, model
  - requirements: R1 to R6 met
  - rollback_point: b9cf73651c6cbb94f8e74f5eb5a7d02750fc5568
