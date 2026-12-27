---
zhrn-plan: 1
lane: high-risk
base: 08beb7e1226e360ff270e8aa102dc26ccce45081 rc=0
until: merged
roles: owner owner
phase: rerun
a: goal 1 yes agent 08beb7e1226e360ff270e8aa102dc26ccce45081 5d515d0f1b5c
p: rerun 1 output,unit,integration,property,model	cd cli && bun test tests/unit/plan/covered.test.ts	grep -q 'planless covered change' scripts/ci/test-plan-guard.sh && bash scripts/ci/test-plan-guard.sh --range	cd cli && bun test tests/unit/check/synced.test.ts	cd cli && bun test tests/unit/plan/covered.test.ts tests/unit/plan/policy.test.ts	grep -q 'synced' scripts/ci/test-formal-domain.sh && bash scripts/ci/test-formal-domain.sh --record installer	cd cli && bun test tests/unit/plan/deploy-yes.test.ts	bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only 'installer-*' --only transaction-plan --only projection-documents	bun cli/src/cli.ts check formal --expect violation --violation-exit 10 -- bun --bun cli/tests/formal/installer-uninstall/roundtrip_broken.fc.ts	bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only run-flow --only 'plan-*'	bun cli/src/cli.ts check formal --expect violation --violation-exit 10 -- bun --bun cli/tests/formal/run-flow/flow_broken.fc.ts	bash scripts/ci/test-plan-guard.sh	bash scripts/ci/test-behaviour-list.sh
v: rerun 1 APPROVED full independent opus c6feb1b4156fe217ffe11b1f004d93820540e7bf 952b2506da57
close: c6feb1b4156fe217ffe11b1f004d93820540e7bf
---
# checks-in-step

## Goal
- outcome: any pull request that changes covered code reruns that domain's checks on that code, with or without a plan, and on a run `until: live` code nobody judged is neither deployed nor closed.
- success_signal: a change without a plan that breaks the installer is refused by `zhrn plan guard --range` and the fixed one passes; code changed after the last gate is refused at `may-deploy`, `answer live` and `close` until it is judged.
- actors: the owner, who asked for step 8; the writer; an independent verifier.
- authority: the owner, 2026-12-26: "Làm tiếp plan viết lại zhrn: bước 3c (dọn test) rồi bước 8 (chạy kiểm chứng trên mọi PR)"; "Chốt cho bước 8 của zhrn: phần chặn deploy code đã sửa sau lần duyệt cuối (stale-gate) gộp luôn vào bước 8, không tách PR riêng"; and "Cho merge cả 4" for the merge once an independent reviewer approves and CI is green.
- assumptions:
  - CI checks out the merge result with full history, so the range head is in the tree that is tested.
  - the digest of a model's source shows that someone renewed it, not that they reread the model.
  - `plan-guard-range` is a required check and `formal-domain` is not, so the rule belongs in the guard.
- requirements:
  - R1: `--range` over a diff that matches a domain reruns its checks even when no plan changed, and refuses on failure | acceptance: `cd cli && bun test tests/unit/plan/covered.test.ts` | source: prs/04-08, PR 8 R1
  - R2: the same holds end to end in a real repository | acceptance: `grep -q 'planless covered change' scripts/ci/test-plan-guard.sh && bash scripts/ci/test-plan-guard.sh --range` | source: PR 8 R2
  - R3: a hand-written model whose source files changed since it was last synced is refused as stale, and passes once synced | acceptance: `cd cli && bun test tests/unit/check/synced.test.ts` | source: PR 8 R3
  - R4: a PR cannot drop or weaken its own coverage without the owner's approval line; renewing a digest is no weakening | acceptance: `cd cli && bun test tests/unit/plan/covered.test.ts tests/unit/plan/policy.test.ts` | source: PR 8 R4
  - R5: all matched checks together stop at 300 s with a refusal, never a pass | acceptance: `cd cli && bun test tests/unit/plan/covered.test.ts` | source: PR 8 R5
  - R6: every hand model in the installer domain names its source and sync digest | acceptance: `grep -q 'synced' scripts/ci/test-formal-domain.sh && bash scripts/ci/test-formal-domain.sh --record installer` | source: PR 8 R6
  - R7: on a run `until: live`, code that changed after the last gate is not deployed, not recorded as live and not closed until a phase is judged on it | acceptance: `cd cli && bun test tests/unit/plan/deploy-yes.test.ts` | source: the owner, 2026-12-26; `cli/tests/formal/run-flow/TRIAGE.md`, stale-gate
- non-goals:
  - NG1: no new CI job and no new hook.
  - NG2: no stored result file.
  - NG3: no reruns for code outside a listed domain.
  - NG4: the hand models of the domain run-flow are not tied to their sources by a digest; `verify-run-flow` says so.
  - NG5: a run that ends before a deploy (`until: merged`, `pr`, `verified`, or no contract) still closes after a later code commit, as before; the owner asked to stop the deploy.

## Phases and Verification
- approach: decide it in `guardDiff`, before the return for a diff without a plan, and compare the live commit with the judged ones by content outside the plan. Rejected: making `formal-domain` a required check, because other repositories have only the guard.
- risks: a PR that touches all three domains nears the 300 s limit → measured on this PR; the limit refuses and names it.
- recovery: revert the commit; the policy file keeps working with the older guard.
- phase_slug: `rerun`
  - goal: R1, R2, R3, R4, R5, R6, R7 | depends_on: none
  - surfaces: `cli/src/plan/**`, `cli/src/check/formal.ts`, their tests, `cli/tests/formal/{run-flow,plan-contract,transaction-plan}/**`, `scripts/ci/{test-plan-guard,test-formal-domain}.sh`, `.monows/proof-policy.json`, `.claude/**`, `.github/workflows/cli-ci.yml`, the skills and records that state the rule, `CHANGELOG.md` | avoided: `.monows/plans/completed/`, `cli/src/installer/ci-template.ts`
  - escalate_when: a broken change is accepted, or the three domains do not fit in 300 s on CI.
  - tasks:
    - T1 the rerun and its limit (owner: writer) — check: `cd cli && bun test tests/unit/plan/covered.test.ts` — stop_if: a broken change is accepted
    - T2 the digest of a hand model (owner: writer) — check: `cd cli && bun test tests/unit/check/synced.test.ts` — stop_if: `src/check` needs an import from `src/plan`
    - T3 judged code only (owner: writer) — check: `cd cli && bun test tests/unit/plan/deploy-yes.test.ts` — stop_if: a run that was judged on the live code is refused

## Log
- 2026-12-27T00:51:38Z — rerun — decision — Reviewed early on a merge preview: no blocker. Fixed from it: the log names the commit that ran, a submodule at the root of a glob is covered, and a lost judged commit has a way out. Kept on purpose: only a run until live is held to judged code (NG5).
- 2026-12-27T01:14:32Z — rerun — decision — absorb: guard cli/tests/unit/plan/covered.test.ts

## Validation
- 2026-12-27T01:14:32Z — phase `rerun` — verdict: APPROVED — mode: full
  - `cd cli && bun test tests/unit/plan/covered.test.ts` — exit 0
  - `grep -q 'planless covered change' scripts/ci/test-plan-guard.sh && bash scripts/ci/test-plan-guard.sh --range` — exit 0
  - `cd cli && bun test tests/unit/check/synced.test.ts` — exit 0
  - `cd cli && bun test tests/unit/plan/covered.test.ts tests/unit/plan/policy.test.ts` — exit 0
  - `grep -q 'synced' scripts/ci/test-formal-domain.sh && bash scripts/ci/test-formal-domain.sh --record installer` — exit 0
  - `cd cli && bun test tests/unit/plan/deploy-yes.test.ts` — exit 0
  - `bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only 'installer-*' --only transaction-plan --only projection-documents` — exit 0
  - `bun cli/src/cli.ts check formal --expect violation --violation-exit 10 -- bun --bun cli/tests/formal/installer-uninstall/roundtrip_broken.fc.ts` — exit 0
  - `bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only run-flow --only 'plan-*'` — exit 0
  - `bun cli/src/cli.ts check formal --expect violation --violation-exit 10 -- bun --bun cli/tests/formal/run-flow/flow_broken.fc.ts` — exit 0
  - `bash scripts/ci/test-plan-guard.sh` — exit 0
  - `bash scripts/ci/test-behaviour-list.sh` — exit 0
  - scope: on target — `cli/src/plan`, `cli/src/check/formal.ts`, their tests and models, the policy, two scripts, the skills and records that state the rule
  - proof_classes: output, unit, integration, property, model
  - judge: independent
  - judge_model: opus
  - judged_sha: c6feb1b4156fe217ffe11b1f004d93820540e7bf
  - requirements: R1 to R7 met
  - rollback_point: 08beb7e1226e360ff270e8aa102dc26ccce45081
