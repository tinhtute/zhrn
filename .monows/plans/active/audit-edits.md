---
zhrn-plan: 1
lane: high-risk
base: 2eeffd6c1b70b89066972e4c2e7494771561870e rc=1
phase: apply
p: apply 1 output,unit,integration	cmp -s .monows/WORKFLOW.md cli/docs/embedded/WORKFLOW.md && ! grep -q 'as of 2026-10-21' .monows/WORKFLOW.md && grep -qF 'never claude-opus-x' cli/src/plan/guard.ts && grep -q 'environment problem' agents/engineer.md && grep -q 'environment problem' agents/worker.md && grep -q 'scope or environment' agents/sub-lead.md && grep -qF 'BLOCKED (environment)' skills/stages/work/references/operator-rules.md && grep -q '^TIMEBOX    a UTC deadline' skills/stages/work/references/work-swarm.md && ! grep -rqE 'ADR 00(14|17|18|22)' skills/stages/README.md skills/stages/work/references skills/stages/check/references	grep -q 'that can be undone inside SCOPE' skills/stages/work/references/operator-rules.md && grep -q 'check-review.md' agents/verifier.md && ! grep -q 'entry, edit them and print Current State' skills/stages/work/references/work-full.md && ! grep -q 'an L1 .done. in this plan' skills/stages/work/references/work-swarm.md && ! grep -q 'you cannot evaluate from current evidence counts as matched' skills/stages/work/references/work-full.md && ! grep -q 'ask once: single agent' skills/stages/check/references/check-review.md && grep -q 'a plan for other work does not block' skills/stages/brainstorm/references/brainstorm-lock.md && ! grep -q 'exactly one non-empty active plan' skills/stages/to-plan/references/to-plan.md && ! grep -q 'IF any other non-empty plan exists' skills/stages/wayfinder/references/wayfinder.md && grep -q 'plan the request names' skills/stages/work/references/work.md && grep -q 'migrate commit, commit, push' skills/stages/work/references/work-full.md && ! grep -q 'a wave with a verifier' skills/stages/work/references/work-full.md && ! grep -q 'formerly mono-harness' AGENTS.md && ! grep -q 'risk-judge eval was later deleted' AGENTS.md	grep -q 'that can be undone inside SCOPE' skills/poteto/NOTICE.md && bash scripts/ci/test-notice-pin.sh	cd cli && bun test tests/unit	bash scripts/ci/test-plan-invariants.sh	bash scripts/ci/test-skill-scripts.sh
---
---
status: active
lane: high-risk
---
# Audit edits: apply the text fixes of the 2026-12-22 skill and agent audits

## Goal
- outcome: the text edits that the harness, prompt and migrate audits of 2026-12-22 classed as safe, and the 14 edits the owner accepted, are in the skills, agents, managed router and AGENTS.md; no program behavior changes.
- success_signal: each edited record's check passes and fails on master 2eeffd6c, and every gate in AGENTS.md § Gate Commands that does not depend on machine speed exits 0 on the branch.
- actors: agents that load these skills and briefs; the owner.
- authority: the audits and patches in PR #448 (`audits/{harness,prompt,migrate}.md`, `safe.patch`, `owner.patch`); owner answer 2026-12-22 through the question tool: take all 14 owner edits; owner go for this step 2026-12-23, up to an open PR.
- requirements:
  - R1: the 18-file safe patch is applied: dead ADR and history references removed, BLOCKED (environment) named in the operator rules, the three agent files and the swarm brief, a brief's TIMEBOX is a UTC deadline, both copies of the managed router stay byte-equal, the one `guard.ts` change is a comment | acceptance: `cmp -s .monows/WORKFLOW.md cli/docs/embedded/WORKFLOW.md && ! grep -q 'as of 2026-10-21' .monows/WORKFLOW.md && grep -qF 'never claude-opus-x' cli/src/plan/guard.ts && grep -q 'environment problem' agents/engineer.md && grep -q 'environment problem' agents/worker.md && grep -q 'scope or environment' agents/sub-lead.md && grep -qF 'BLOCKED (environment)' skills/stages/work/references/operator-rules.md && grep -q '^TIMEBOX    a UTC deadline' skills/stages/work/references/work-swarm.md && ! grep -rqE 'ADR 00(14|17|18|22)' skills/stages/README.md skills/stages/work/references skills/stages/check/references` | source: safe.patch
  - R2: the 14 owner edits are applied: H01, H09, H10, H11, H12, H19 (same edit as P9), P2a, P2b, P2c, P2d, P10, P11d, P11e, P18 | acceptance: `grep -q 'that can be undone inside SCOPE' skills/stages/work/references/operator-rules.md && grep -q 'check-review.md' agents/verifier.md && ! grep -q 'entry, edit them and print Current State' skills/stages/work/references/work-full.md && ! grep -q 'an L1 .done. in this plan' skills/stages/work/references/work-swarm.md && ! grep -q 'you cannot evaluate from current evidence counts as matched' skills/stages/work/references/work-full.md && ! grep -q 'ask once: single agent' skills/stages/check/references/check-review.md && grep -q 'a plan for other work does not block' skills/stages/brainstorm/references/brainstorm-lock.md && ! grep -q 'exactly one non-empty active plan' skills/stages/to-plan/references/to-plan.md && ! grep -q 'IF any other non-empty plan exists' skills/stages/wayfinder/references/wayfinder.md && grep -q 'plan the request names' skills/stages/work/references/work.md && grep -q 'migrate commit, commit, push' skills/stages/work/references/work-full.md && ! grep -q 'a wave with a verifier' skills/stages/work/references/work-full.md && ! grep -q 'formerly mono-harness' AGENTS.md && ! grep -q 'risk-judge eval was later deleted' AGENTS.md` | source: owner.patch; owner answer 2026-12-22
  - R3: `skills/poteto/NOTICE.md` no longer says that every choice that can be undone moves to the coordinator, and says what H01 now leaves to the worker | acceptance: `grep -q 'that can be undone inside SCOPE' skills/poteto/NOTICE.md && bash scripts/ci/test-notice-pin.sh` | source: harness.md H01; owner answer 2026-12-22
  - R4: tests, plan rules and skill scripts still pass | acceptance: `cd cli && bun test tests/unit` and `bash scripts/ci/test-plan-invariants.sh` and `bash scripts/ci/test-skill-scripts.sh` | source: AGENTS.md § Gate Commands
- non-goals:
  - NG1: deleting any file; P1, P7b and P14b belong to the later `cut-unused` step.
  - NG2: the measure and drop records, and the owner records M5b and M8.
  - NG3: a change to CLI behavior, output or exit codes, a version bump or a release.
  - NG4: merging; the run stops at an open PR.

## Phases and Verification
- approach: one phase, because the owner patch applies only on top of the safe patch and both share files; the Lead applies the two reviewed patches unchanged and writes the one NOTICE clause. Rejected: re-typing the edits by record (more ways to drift from the reviewed text) and one phase per patch (a second gate with no separate risk).
- risks: the audits ran on 8e6b5350 and master has moved → `git apply` without fuzz must succeed, else stop; an edit breaks a test that pins the old text → the unit tests and the plan rules run on the result; H01 gives the worker more room → bounded to choices that can be undone inside SCOPE and touch no ACCEPTANCE line or public behavior, enforced by the brief text only, not by a hook.
- seams: existing: `bun test`, `test-plan-invariants.sh`, `test-skill-scripts.sh`, `test-notice-pin.sh`. New: none.
- constraints: no file deleted; no edit under `.monows/plans/completed/`; the owner's uncommitted AGENTS.md change in the main checkout is not touched or included.
- recovery: revert the edit commits; the branch is independent of every other step.
- phase_slug: `apply`
  status: in-progress
  - goal: R1, R2, R3, R4 | depends_on: none
  - surfaces: the files named by safe.patch and owner.patch, `skills/poteto/NOTICE.md` | avoided: `cli/src/**` beyond the comment in `cli/src/plan/guard.ts`, `.github/**`, `models.json`, `.monows/plans/completed/`
  - escalate_when: a patch does not apply cleanly, or an edit needs a test to be weakened.
  - wave 1:
    - T1 apply safe.patch (owner: Lead, writes the files the patch names only) — output: 18 files changed — check: `cmp -s .monows/WORKFLOW.md cli/docs/embedded/WORKFLOW.md && ! grep -q 'as of 2026-10-21' .monows/WORKFLOW.md && grep -qF 'never claude-opus-x' cli/src/plan/guard.ts && grep -q 'environment problem' agents/engineer.md && grep -q 'environment problem' agents/worker.md && grep -q 'scope or environment' agents/sub-lead.md && grep -qF 'BLOCKED (environment)' skills/stages/work/references/operator-rules.md && grep -q '^TIMEBOX    a UTC deadline' skills/stages/work/references/work-swarm.md && ! grep -rqE 'ADR 00(14|17|18|22)' skills/stages/README.md skills/stages/work/references skills/stages/check/references` — stop_if: git apply reports a reject
  - wave 2:
    - T2 apply owner.patch and amend the NOTICE clause (owner: Lead, writes the files the patch names and `skills/poteto/NOTICE.md` only) — output: 10 files changed, one NOTICE row amended — check: `grep -q 'that can be undone inside SCOPE' skills/poteto/NOTICE.md && bash scripts/ci/test-notice-pin.sh` — stop_if: git apply reports a reject
  - wave 3:
    - T3 run the gates on the committed tree (owner: Lead) — output: every gate exits 0 — check: `bash scripts/ci/test-plan-invariants.sh` — stop_if: a gate that passes on 2eeffd6c fails here
  - phase check: `cmp -s .monows/WORKFLOW.md cli/docs/embedded/WORKFLOW.md && ! grep -q 'as of 2026-10-21' .monows/WORKFLOW.md && grep -qF 'never claude-opus-x' cli/src/plan/guard.ts && grep -q 'environment problem' agents/engineer.md && grep -q 'environment problem' agents/worker.md && grep -q 'scope or environment' agents/sub-lead.md && grep -qF 'BLOCKED (environment)' skills/stages/work/references/operator-rules.md && grep -q '^TIMEBOX    a UTC deadline' skills/stages/work/references/work-swarm.md && ! grep -rqE 'ADR 00(14|17|18|22)' skills/stages/README.md skills/stages/work/references skills/stages/check/references` `grep -q 'that can be undone inside SCOPE' skills/stages/work/references/operator-rules.md && grep -q 'check-review.md' agents/verifier.md && ! grep -q 'entry, edit them and print Current State' skills/stages/work/references/work-full.md && ! grep -q 'an L1 .done. in this plan' skills/stages/work/references/work-swarm.md && ! grep -q 'you cannot evaluate from current evidence counts as matched' skills/stages/work/references/work-full.md && ! grep -q 'ask once: single agent' skills/stages/check/references/check-review.md && grep -q 'a plan for other work does not block' skills/stages/brainstorm/references/brainstorm-lock.md && ! grep -q 'exactly one non-empty active plan' skills/stages/to-plan/references/to-plan.md && ! grep -q 'IF any other non-empty plan exists' skills/stages/wayfinder/references/wayfinder.md && grep -q 'plan the request names' skills/stages/work/references/work.md && grep -q 'migrate commit, commit, push' skills/stages/work/references/work-full.md && ! grep -q 'a wave with a verifier' skills/stages/work/references/work-full.md && ! grep -q 'formerly mono-harness' AGENTS.md && ! grep -q 'risk-judge eval was later deleted' AGENTS.md` `grep -q 'that can be undone inside SCOPE' skills/poteto/NOTICE.md && bash scripts/ci/test-notice-pin.sh` `cd cli && bun test tests/unit` `bash scripts/ci/test-plan-invariants.sh` `bash scripts/ci/test-skill-scripts.sh`

## Log
- 2026-12-23T11:49:45Z — apply — start — wave 1 to 3 run by the Lead in this session; no sub-agent writes
- 2026-12-23T11:49:45Z — apply — decision — TRM: medium: tests and plan rules cover the edited surfaces and master 2eeffd6c is green; base rc=1 is the text checks failing before the edits, as intended

## Validation

## Current State and Next Action
- active_phase: apply
- lifecycle_status: in-progress
- blockers: none
- open_items: none
- exact_next_action: work full phase apply
