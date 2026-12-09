---
zhrn-plan: 1
lane: high-risk
base: e9dd49ac07e486b8a628dc3642414f02561b9711 rc=0
phase: followup
p: followup 1 output,unit,integration	cd cli && bun test tests/unit/plan/guard.test.ts tests/unit/teamwork	bash scripts/ci/test-agent-models.sh && bash scripts/ci/test-plan-guard.sh	cd cli && bun run src/cli.ts teamwork conformance --runtime mock	bash scripts/ci/test-zhrn-ts.sh && bash scripts/ci/validate-skills.sh && bash scripts/ci/test-skill-scripts.sh
v: followup 1 APPROVED full independent claude-opus-5-5 06c718ced98d4dc7c28863a55bf6e35ed5bcd144 f7fad87cb89e
close: 06c718ced98d4dc7c28863a55bf6e35ed5bcd144
---
---
status: active
lane: high-risk
---
# Judge provenance and the post-close conformance delta

## Goal
- outcome: `judge_model` always names the model a judge ran on, a runtime-neutral judge profile is recorded separately in `judge_profile:`, and the conformance change pushed after `teamwork-runtime-pi` closed (f6e95187c523bfb758c241683b4aa23eee0cd976) is gated with its open minors fixed
- success_signal: the guard refuses a `judgeProfiles` id as a judge model and an unknown `judge_profile:`; conformance fails a runtime that persists the refused send after stop and drops the pickup prompt; an independent judge gates this phase at the final SHA on PR #410
- actors: the owner (therealtinhtute); coding agents writing Validation entries
- authority: owner answers 2026-12-09 in this session: the post-close delta gets a follow-up plan on branch `plan/teamwork-runtime-pi` (PR #410, no new branch); the provenance policy follows check-risk.md § Judge (`judge_model` names the model the judge ran on) by splitting the profile into an optional `judge_profile:` checked against `judgeProfiles`
- requirements:
  - R1: `judge_model` accepts only `judges` families (with their versions); a `judgeProfiles` id there is refused with a pointer to `judge_profile:` | acceptance: `cd cli && bun test tests/unit/plan/guard.test.ts` | source: owner 2026-12-09
  - R2: an optional Validation `judge_profile:` must be a `judgeProfiles` id of the range base's `models.json`, in both block and old-shape plans, and check-validation.md, models.json and test-agent-models.sh say so | acceptance: `cd cli && bun test tests/unit/plan/guard.test.ts`, `bash scripts/ci/test-agent-models.sh` | source: owner 2026-12-09
  - R3: conformance takes its post-pickup baseline after the refused send, prints the count it checks, and marks a `handled` steer as unobserved; `TeamworkSendResult` documents `handled` | acceptance: `cd cli && bun test tests/unit/teamwork`, `cd cli && bun run src/cli.ts teamwork conformance --runtime mock` | source: exercise judge delta requests (2)-(4) at 3110359
  - R4: the ordinary gates pass on the final tree | acceptance: `bash scripts/ci/test-zhrn-ts.sh && bash scripts/ci/validate-skills.sh && bash scripts/ci/test-skill-scripts.sh` | source: AGENTS.md Gate Commands
- non-goals:
  - NG1: no merge of PR #410 or #408
  - NG2: no change to the `v:` block line format; the profile lives in the Validation entry only
  - NG3: no live model-backed Pi run; whether real Pi persists a steer sent to an idle agent stays unconfirmed
  - NG4: the earlier runtime minors (2), (3), (5)-(8) of `teamwork-runtime-pi` stay follow-ups

## Phases and Verification
- approach: one phase `followup` on branch `plan/teamwork-runtime-pi`: guard and docs for the profile split, then the conformance minors; one independent judge reviews the f6e9518 delta and this phase together at the final SHA. Rejected: gating f6e9518 inside `teamwork-runtime-pi`, because `zhrn plan` refuses any line after `close`; reverting f6e9518, because the owner chose a follow-up plan
- constraints: no new branch, no merge, no `--no-verify`, no force push; `.monows/plans/completed/` immutable; scripts/ci is an always-review path
- risks: a plan that wrote `judge_model: capable` would now be refused → none exists in the repository (checked with rg); in a block plan the profile check reads only the Validation entry whose phase and judged_sha (7+ hex) match a v line the commit adds → a profile on an entry with no or another judged_sha, a second judge_profile bullet, or an entry committed after its v line is not checked (judge request 2 at 0edcd7c; named in check-validation.md § What the Guards Cannot Check)
- recovery: revert this plan's commits on the branch
- seams: `judgePolicyOf`, `judgeModelAllowed`, `JudgeRange.profiles` in `cli/src/plan/guard.ts`; `runTeamworkConformance`; `TeamworkSendResult`
- phase_slug: `followup`
  status: in-progress
  - goal: R1, R2, R3, R4 | depends_on: none
  - surfaces: `cli/src/plan/guard.ts`, `cli/tests/unit/plan/guard.test.ts`, `skills/stages/check/references/check-validation.md`, `models.json`, `scripts/ci/test-agent-models.sh`, `cli/src/teamwork/conformance.ts`, `cli/src/teamwork/types.ts`, `cli/tests/unit/teamwork/conformance.test.ts` | avoided: `.monows/plans/completed/`, `cli/src/plan/block.ts` (block format)
  - phase check: `cd cli && bun test tests/unit/plan/guard.test.ts tests/unit/teamwork` `bash scripts/ci/test-agent-models.sh && bash scripts/ci/test-plan-guard.sh` `cd cli && bun run src/cli.ts teamwork conformance --runtime mock` `bash scripts/ci/test-zhrn-ts.sh && bash scripts/ci/validate-skills.sh && bash scripts/ci/test-skill-scripts.sh`

## Log
- 2026-12-09T08:37:27Z — followup — decision — owner answers: a follow-up plan on `plan/teamwork-runtime-pi` gates the post-close delta f6e9518; provenance follows check-risk.md § Judge, with an optional `judge_profile:` checked against `judgeProfiles`
- 2026-12-09T08:37:27Z — followup — progress — red check: the 6 new tests (4 guard, 2 conformance) fail on e9dd49ac07e486b8a628dc3642414f02561b9711 and pass on the working tree

- 2026-12-09T08:46:05Z — followup — progress — Devin Review fixes are locally green: staged old-shape high-risk/full entries with `judge_profile:` now prepare the judge range before validation, and the plan phase/Current State use the exact `in-progress` preflight spelling; checks `cd cli && bun test tests/unit/plan/guard.test.ts tests/unit/teamwork` rc=0 (92 pass), `bash scripts/ci/test-agent-models.sh && bash scripts/ci/test-plan-guard.sh` rc=0 (75 pass), and `bash scripts/ci/test-zhrn-ts.sh && bash scripts/ci/validate-skills.sh && bash scripts/ci/test-skill-scripts.sh` rc=0 (528 Bun tests, 22 skills, 62 skill-script tests)

- 2026-12-09T08:52:10Z — followup — progress — the follow-up Devin Review provenance finding is fixed: old-shape high-risk/full Validation entries now check `judge_model` against range-base `judges`, reject a `judgeProfiles` id there with the `judge_profile:` pointer, and check `judged_sha` range membership whether or not a profile is present; regression coverage includes a real staged old-shape repo for valid profile, disallowed model and out-of-range sha; checks `cd cli && bun test tests/unit/plan/guard.test.ts tests/unit/teamwork` rc=0 (94 pass), `bash scripts/ci/test-agent-models.sh && bash scripts/ci/test-plan-guard.sh` rc=0 (75 pass), and `bash scripts/ci/test-zhrn-ts.sh && bash scripts/ci/validate-skills.sh && bash scripts/ci/test-skill-scripts.sh` rc=0 (530 Bun tests, 22 skills, 62 skill-script tests)
- 2026-12-09T09:02:26Z — followup — decision — first independent pass at 0edcd7cd8a960d5ad0c1ac4efd0cfa21b3f296a4 (opus verifier, claude-opus-5-5): APPROVE_WITH_REQUESTS; (1) major staged old-shape judge range and (5) old-shape judge_model family are fixed by 3aa8476 and 942923c; fixed now: (3) a late-persisted spawn prompt could stand in for a dropped steer (the initial inspect waits for the spawn turn), (6) the checkBlock doc comment moved back, (2) the block-plan profile scope named as a gap in the risk line and check-validation.md; left open: (4) the post-refusal re-baseline is skipped when a stopped inspect reports no turns (Pi refuses before sending)
- 2026-12-09T09:02:26Z — followup — progress — red check: the new late-spawn-prompt conformance test fails on 0edcd7c and passes on the working tree

## Validation

- 2026-12-09T09:11:49Z — phase `followup` — verdict: APPROVED — mode: full
  - `cd cli && bun test tests/unit/plan/guard.test.ts tests/unit/teamwork` — rc=0 — 95 pass 0 fail
  - `bash scripts/ci/test-agent-models.sh && bash scripts/ci/test-plan-guard.sh` — rc=0 — agent models OK (6 agents); 75 passed 0 failed
  - `cd cli && bun run src/cli.ts teamwork conformance --runtime mock` — rc=0 — ok:true; initial inspect idle turns=1; steering queued turns=2; first post-pickup turn: persisted turns 2 -> 3
  - `bash scripts/ci/test-zhrn-ts.sh && bash scripts/ci/validate-skills.sh && bash scripts/ci/test-skill-scripts.sh` — rc=0 — typecheck, 530 pass 0 fail, package deterministic; 22 skills valid; 62 passed 0 failed
  - scope: on target for R1-R4 over e9dd49a..06c718c, which gates the post-close delta f6e9518/3110359 of teamwork-runtime-pi; includes commits by another actor (3aa8476, ba1715e, 492192e, 942923c, fd1122c), judged at the same head; the 4 new tests fail on 0edcd7c; `zhrn plan guard --range 04351d8..06c718c` rc=0 (29 proofs re-executed)
  - proof_classes: output, unit, integration
  - requirements: R1 met (judge_model is a judges family on v lines and old-shape entries; a judgeProfiles id there is refused with the judge_profile: pointer) | R2 met (judge_profile: checked against judgeProfiles at the range base for block and old-shape plans, staged and range; docs agree: check-validation.md, models.json, test-agent-models.sh, check-risk.md § Judge) | R3 met (initial inspect waits for the spawn turn, a queued steer must persist before stop, re-baseline after the refused send, a handled steer is marked persistence not observed) | R4 met (proof 4)
  - rollback_point: e9dd49ac07e486b8a628dc3642414f02561b9711
  - requests: first pass at 0edcd7c was APPROVE_WITH_REQUESTS — (1) major, fixed at 3aa8476 — the staged hook never prepared the judge range for an old-shape plan; (5) minor, fixed at 942923c — old-shape judge_model checked for presence only; (3) minor, fixed at 06c718c — a late spawn prompt could stand in for a dropped steer; (6) minor, fixed at 06c718c — displaced checkBlock doc comment; (2) minor, closed as a named gap at 06c718c — block-plan judge_profile scope; remaining: (a) minor, open — conformance.ts:~90 skips the re-baseline when a stopped inspect reports no turns (Pi); (b) minor, open — guard.ts:~566/577 an old-shape high-risk entry with no default branch is refused with next: zhrn plan migrate instead of the push/ZHRN_DEFAULT_BRANCH hint
  - judge: independent
  - judge_model: claude-opus-5-5
  - judged_sha: 06c718ced98d4dc7c28863a55bf6e35ed5bcd144
  - proof_gaps: judge: independent is testimony; block-plan judge_profile: is read only on the entry matching a v line the commit adds; conformance ran against the mock only, real Pi idle-steer persistence unconfirmed (NG3); the range run used local master, not a CI plan-guard-range job

## Current State
- active_phase: followup
- lifecycle_status: closed
- open_items: none for this plan; minors (a) conformance re-baseline without turns and (b) old-shape no-default-branch hint stay follow-ups
- exact_next_action: none — closed; the owner merges PR #410
