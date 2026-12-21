---
zhrn-plan: 1
lane: high-risk
base: b11fd3b5996b2b12725f0666dbfdd0fd25aa4f7d rc=1
phase: consumer
phase: classes
phase: rungs
phase: policy
after: policy consumer,classes
phase: pilot
p: consumer 1 output,unit,integration	bash scripts/ci/test-plan-consumer.sh	bash scripts/ci/test-guards.sh	cd cli && bun test tests/unit/plan tests/unit/installer
p: classes 1 output,unit,integration	cd cli && bun test tests/unit/plan	cd cli && bun test tests/unit/check	cd cli && bun run typecheck
p: rungs 1 output,unit,integration	cd cli && bun test && ! git grep -n 'seven layers' -- ../skills ../AGENTS.md .
p: policy 1 output,unit,integration	bash scripts/ci/test-plan-guard.sh	cd cli && bun test && grep -q -- '--expect violation' ../skills/stages/check/references/check.md
p: pilot 1 output,unit,integration	bash scripts/ci/test-formal-pilot.sh	bash scripts/ci/test-formal-pilot.sh --check-report
---
---
status: active
lane: high-risk
---
# Formal gate: consumer fixes, formal proof classes, pilot on zhrn

## Goal
- outcome: `zhrn plan guard` gates formal checks by what it can verify itself, and a consumer repository can run the high-risk lane: the guard accepts three formal proof classes and, on paths a repository declares, refuses a gate that lacks a pass/violation command pair; a consumer closes a high-risk plan without adding a file; a pilot over all of zhrn's TypeScript triages every module under `cli/src/` to the formal tool that fits it, runs each tool where it fits, and shows which tool catches a real bug.
- success_signal: every acceptance command below exits 0 on a bare checkout whose only setup is `bun install` in `cli/`, each within the 300 s proof limit; `.monows/research/tla-ts/README.md` holds the triage table with one row per file under `cli/src/` and the pilot results; every phase's last gate line is mode `full`, judge `independent`, judge model `opus`.
- actors: the owner (decides, reviews always-review paths); coding agents that run the stages; consumer repositories that install `zhrn` and its hooks.
- authority: owner decisions of 2026-12-19 and 2026-12-20 (three grill rounds) recorded in `.monows/research/formal-verification/README.md` § Decided and `.monows/research/zhrn-verification/README.md`; the two architect reports `adr-proof-classes.md` and `adr-consumer-models.md` in `.monows/research/formal-verification/`; findings F1, F2, F3 and L1 in the verification note; owner decision of 2026-12-21 on the pilot scope (all of zhrn's TypeScript, note under `.monows/research/tla-ts/`, no one-session cap), which restores the 2026-12-19 answer. This plan supersedes "one combined plan" (2026-12-19) and "install writes a default models.json" (2026-12-20): see NG1, NG2 and R1.
- requirements:
  - R1: in a throwaway consumer repository with no `models.json` at the base commit, a high-risk plan whose final gate is mode full, judge independent, judge model `opus` passes the guard and closes, using a judges list built into the `zhrn` binary from this repository's `models.json`; a judge model outside that list is refused; a consumer `models.json` with a `judges` array at the base replaces the built-in list; a `models.json` at the base that lists no judges is refused with a next action that names the edit to make, never `git fetch origin`; the repro fails on the binary before the change | acceptance: `bash scripts/ci/test-plan-consumer.sh` | source: F1; grill round 3 (built-in fallback); adr-consumer-models.md
  - R2: the consumer pre-push hook re-runs proofs only for a push to the default branch and calls the guard with `--no-proofs` for every other ref; the test covers both cases | acceptance: `bash scripts/ci/test-plan-consumer.sh` | source: F2; owner 2026-12-19
  - R3: the bash commit-msg hook and `cli/src/plan/trailer.ts` accept the same conventional subjects, `feat!: x` and `feat(scope)!: x` included, and both refuse `feat x`; one fixture list drives both checks | acceptance: `bash scripts/ci/test-guards.sh` | source: L1; owner 2026-12-19
  - R4: `zhrn install` writes a CI workflow template into the consumer that runs `zhrn plan guard --range` over the pull-request range; an existing file at that path is left untouched; `zhrn uninstall` removes an unchanged template and `git status --porcelain` is empty afterwards in a fresh repository | acceptance: `bash scripts/ci/test-plan-consumer.sh` | source: F3; owner 2026-12-19 (consumers get a template)
  - R5: a `p:` line accepts the classes `property`, `model` and `proof` after `integration` in the canonical order; `zhrn plan new` and `amend` accept them in `--classes`; every block under `.monows/plans/completed/` parses and hashes to the same bytes as before; an unknown class or a wrong order is refused | acceptance: `cd cli && bun test tests/unit/plan` | source: owner 2026-12-20 (option B), confirmed in grill round 3
  - R6: a `zhrn` wrapper subcommand (working name `zhrn check formal`; `to-plan` confirms the name) runs a checker command and reports one of pass, violation, inconclusive, tool missing or spec error, each with its own exit code; with `--expect pass` or `--expect violation` it exits 0 only on that outcome, so a missing tool, a timeout or a parse error never satisfies `--expect violation` | acceptance: `cd cli && bun test tests/unit/check` | source: formal note § 3; grill round 3 (class and command pair)
  - R7: a machine-read policy file (working name `.monows/proof-policy.json`; `to-plan` confirms it) maps path globs to a required class; when a range's changed paths match a glob, the guard refuses an approvable gate line unless the gated phase's current proof set lists that class and holds both a wrapper `--expect pass` command and a wrapper `--expect violation` command; no policy file at the base means no new requirement; a policy file at the base that does not parse is refused (fail closed); the policy is read at the base commit; a change to the policy file raises the lane to `high-risk`; a change that removes or weakens an entry is refused without an owner decision line | acceptance: `bash scripts/ci/test-plan-guard.sh` | source: grill round 2 (machine-read file, no `AGENTS.md` text); grill round 3; adr-proof-classes.md
  - R8: the Lane Matrix in `skills/stages/check/references/check.md` and `check-validation.md` name the three classes, the policy file and the command-pair rule, and agree with the guard | acceptance: `cd cli && bun test && grep -q -- '--expect violation' ../skills/stages/check/references/check.md` | source: check.md:5 (the guard does not read the matrix, so both change together)
  - R9: `skills/stages/retro/references/encoding-invariants.md` orders checks on five rungs (proof, model, property, example, judge) in place of the seven layers: the typecheck and codebase shape sit on the proof rung, replayed goldens on the example rung, hooks and CI move to the enforcement-reach section, and agent text is stated to be no check; `AGENTS.md`, `codify.md`, `retro.md`, `skills/stages/README.md` and the `AGENTS.gate-commands.md` fixture agree with it | acceptance: `cd cli && bun test && ! git grep -n 'seven layers' -- ../skills ../AGENTS.md .` | source: grill round 1 (replace the ladder), round 2 (mapping)
  - R10: every file under `cli/src/` has one triage row in `.monows/research/tla-ts/README.md` naming, for each of fast-check, Quint and TLA-ts, either `fits` with the property or model to check, or `none` with the reason; for every `fits` cell the check runs from this repository with devDependencies only, next to a broken variant that the tool must report as a violation; the plan verbs (`cli/src/plan/verbs.ts`) and the merge driver (`cli/src/plan/merge.ts`) are checked by all three tools whatever the triage says; a tool that cannot run with the `plan-guard-range` job's toolchain is run locally and marked local-only, not put in a proof | acceptance: `bash scripts/ci/test-formal-pilot.sh` | source: owner grill 2026-12-19 (triage over all TypeScript; pilot on plan verbs and merge driver); owner 2026-12-21 (all TypeScript); grill round 1 (all three tools, TLA-ts licence accepted for a pilot), round 2 (proofs use bun-installed tools only)
  - R11: `.monows/research/tla-ts/README.md` has, beside the triage table, one result row per checked module and tool with its coverage label, runtime, whether it runs in CI, and each bug found with a repro; it states per tool whether it caught a real bug and whether one model can replace the 10 `test-plan-guard.sh` rows of `scripts/ci/plan-invariants.tsv`; the report check fails when a file under `cli/src/` has no triage row or a `fits` cell has no result row; every bug found is fixed with a regression test in this plan or logged as a `decision` | acceptance: `bash scripts/ci/test-formal-pilot.sh --check-report` | source: owner grill 2026-12-19 (criterion: catches a real bug; table per module; fix in the same work; note under `.monows/research/tla-ts/`); owner 2026-12-21
- non-goals:
  - NG1: the `create-formal` skill and the onboard `formal` row; they are the next plan, written after the pilot reports.
  - NG2: repository slimming (L2, L3, L4, L5) and hook chaining (F4).
  - NG3: a new CI workflow or job in this repository, or a toolchain change to `.github/workflows/cli-ci.yml` (no JDK setup).
  - NG4: writing `models.json`, a policy file or any formal artifact into a consumer; the managed set grows only by the CI workflow template of R4.
  - NG5: TLA-ts beyond a pilot devDependency in `cli/`: no bundling, no default, no install into a consumer.
  - NG6: JVM-based checkers (TLC, `quint verify`, Apalache) as plan proofs; they run locally and only the result enters the pilot note.
  - NG7: proving that a wrapped command is a real checker, or checking a change to a covered path that no plan gates; both stay stated enforcement gaps.
  - NG8: three tools on every file: a module the triage marks `none` for a tool gets the reason, not a forced check; `cli/tests/`, `cli/scripts/` and the bash under `scripts/` are outside the triage.
  - NG9: merging the pull request, tagging a release, or touching `.monows/plans/completed/`.

## Phases and Verification
- approach: five phases cut along write sets, so the guard core (`cli/src/plan/guard.ts`) has one writer at a time: `consumer` (judges fallback, hooks, CI template), `classes` (three proof classes and the wrapper), `rungs` (docs ladder) and `pilot` start together in separate worktrees off one base commit; `policy` starts after `consumer` and `classes` are integrated because it edits the guard both touched. The working seam names are adopted as final: `zhrn check formal` and `.monows/proof-policy.json`. The three pilot tools are exact-pinned devDependencies of `cli/` and run under `bun --bun`, measured on 2026-12-21: TLA-ts exits 12 on a violation and 0 on a pass, `quint run` exits 1 and 0, fast-check has named exports only. This plan's own phases declare `output,unit,integration`, because the installed hook binary (0.46.1) predates R5 and would refuse a block that names a new class. Rejected: one sequential phase per requirement (no parallel work, eleven gates) and a pilot that forces three tools on all 52 files (NG8).
- risks: R1 and R7 both edit `guard.ts` → `policy` branches only from the integrated tree; R3 changes a hook template in `scripts/install-git-hooks.sh`, and the installed hooks are shared by every worktree → its writer leaves the change uncommitted and the Lead integrates it last, then reinstalls hooks only with the owner's go; the pilot run may pass 300 s → `test-formal-pilot.sh` prints its wall time and fails above 240 s, and the Lead splits it per module if it does; `quint run` defaults to a downloaded Rust backend → the pilot pins `--backend=typescript` or marks the Quint rows local-only; TLA-ts writes `*_TTrace_*.tla` files into the working directory → the pilot runs it in a temp directory. Stop and recover: a phase check that fails twice with no new evidence stops the phase and goes to the owner; every writer works in its own worktree, so a rejected result is dropped by not merging it.
- seams: existing: `zhrn plan guard` exit codes and refusal lines, `zhrn plan new|amend --classes`, `zhrn install|uninstall` in a throwaway repository, the commit-msg hook, `bun test`. New (confirmed by this plan): `zhrn check formal [--expect pass|violation] -- <cmd>`; `.monows/proof-policy.json` read at the base commit; `scripts/ci/test-formal-pilot.sh [--check-report]`.
- constraints: no new CI job or toolchain change (NG3); nothing written into a consumer beyond the CI template (NG4); `zhrn` is exercised only in throwaway repositories; no push, merge or hook reinstall without the owner; `.monows/plans/completed/` is not touched.
- recovery: each phase is one or more commits on `feat/formal-gate`; revert the phase's commits to return to the previous usable state. The devDependencies are removed by reverting the `cli/package.json` and `cli/bun.lock` commit.
- phase_slug: `consumer`
  status: in-progress
  - goal: R1, R2, R3, R4 | depends_on: none
  - surfaces: `cli/src/plan/guard.ts` (judges source only), `cli/src/installer/**`, `scripts/install-git-hooks.sh` (commit-msg subject pattern), `scripts/ci/test-plan-consumer.sh`, `scripts/ci/test-guards.sh`, `cli/tests/unit/**` | avoided: `cli/src/check/**`, `cli/src/plan/types.ts`, `cli/src/plan/block.ts`, skills, `.github/**`
  - escalate_when: the built-in judges list cannot be embedded without changing the release packaging contract, or R4's template needs a `zhrn` release that does not exist to be testable at all.
  - wave 1:
    - T1 built-in judges fallback, pre-push `--no-proofs` for non-default refs, CI workflow template on install and its removal on uninstall (owner: engineer, writes `cli/src/plan/guard.ts`, `cli/src/installer/**`, `cli/scripts/**`, `scripts/ci/test-plan-consumer.sh`, `cli/tests/unit/installer/**`, `cli/tests/unit/plan/guard.test.ts` only) — output: R1, R2 and R4 cases in `test-plan-consumer.sh`, the R1 repro failing on the base binary — check: `bash scripts/ci/test-plan-consumer.sh` — stop_if: a case needs a file written into the consumer beyond the template
    - T2 one fixture list of conventional subjects drives the bash commit-msg hook and `trailer.ts` (owner: engineer, writes `scripts/install-git-hooks.sh`, `scripts/ci/test-guards.sh`, `scripts/ci/fixtures/**`, `cli/src/plan/trailer.ts`, `cli/tests/unit/plan/trailer.test.ts` only; leaves the change uncommitted) — output: `feat!: x` and `feat(scope)!: x` accepted and `feat x` refused by both — check: `bash scripts/ci/test-guards.sh` — stop_if: the check needs the installed hooks replaced
  - phase check: `bash scripts/ci/test-plan-consumer.sh` `bash scripts/ci/test-guards.sh` `cd cli && bun test tests/unit/plan tests/unit/installer`
- phase_slug: `classes`
  status: in-progress
  - goal: R5, R6 | depends_on: none
  - surfaces: `cli/src/plan/types.ts`, `cli/src/plan/block.ts`, `cli/src/plan/verbs.ts`, `cli/src/plan/migrate.ts`, `cli/src/check/**`, `cli/tests/unit/plan/**`, `cli/tests/unit/check/**` | avoided: `cli/src/plan/guard.ts` beyond a class-list import, `cli/src/installer/**`, scripts
  - escalate_when: a completed plan's block would hash to different bytes, or a lane would have to require a new class by default.
  - wave 1:
    - T1 classes `property`, `model`, `proof` after `integration` in the canonical order (owner: engineer, writes `cli/src/plan/{types,block,verbs,migrate,refuse}.ts`, `cli/tests/unit/plan/{block,verbs,migrate}.test.ts` only) — output: tests for accept, order, unknown class, and byte-stable completed plans — check: `cd cli && bun test tests/unit/plan` — stop_if: a completed plan changes hash
    - T2 the `zhrn check formal` wrapper with five outcomes and `--expect` (owner: engineer, writes `cli/src/check/formal.ts`, `cli/src/check/index.ts`, `cli/tests/unit/check/formal.test.ts`, `cli/tests/fixtures/formal/**` only) — output: one test per outcome and per `--expect` value, with a missing tool, a timeout and a parse error each failing `--expect violation` — check: `cd cli && bun test tests/unit/check` — stop_if: telling a violation from a tool error needs a per-tool table the Goal does not name
  - phase check: `cd cli && bun test tests/unit/plan` `cd cli && bun test tests/unit/check` `cd cli && bun run typecheck`
- phase_slug: `rungs`
  status: in-progress
  - goal: R9 | depends_on: none
  - surfaces: `skills/stages/retro/references/encoding-invariants.md`, `codify.md`, `retro.md`, `skills/stages/README.md`, `AGENTS.md`, the `AGENTS.gate-commands.md` fixture, embedded copies that mirror them | avoided: `cli/src/**`, `skills/stages/check/**`, `.monows/research/**`
  - escalate_when: a rule on the seven layers has no place on the five rungs or in the enforcement-reach section.
  - wave 1:
    - T1 replace the ladder and bring every file that cites it into agreement (owner: worker, writes the surfaces above only) — output: five rungs, the enforcement-reach section, no `seven layers` left — check: `cd cli && bun test && ! git grep -n 'seven layers' -- ../skills ../AGENTS.md .` — stop_if: `AGENTS.md` differs from the base commit before the edit
  - phase check: `cd cli && bun test && ! git grep -n 'seven layers' -- ../skills ../AGENTS.md .`
- phase_slug: `policy`
  status: planned
  - goal: R7, R8 | depends_on: consumer, classes
  - surfaces: `cli/src/plan/guard.ts`, `cli/src/plan/gitread.ts`, `cli/src/plan/refuse.ts`, `scripts/ci/test-plan-guard.sh`, `cli/tests/unit/plan/guard.test.ts`, `skills/stages/check/references/check.md`, `check-validation.md`, their embedded mirrors | avoided: `cli/src/installer/**`, `cli/src/check/**`, `.github/**`
  - escalate_when: the command-pair rule cannot tell a wrapper command from another command without running it, or the weakening rule needs a new owner-line format.
  - wave 1:
    - T1 the policy file read at the base, the class and command-pair requirement, fail closed on a parse error, lane raise and weakening refusal (owner: engineer on the strongest tier, writes `cli/src/plan/{guard,gitread,refuse}.ts`, `scripts/ci/test-plan-guard.sh`, `cli/tests/unit/plan/guard.test.ts` only) — output: one `test-plan-guard.sh` case per clause of R7 — check: `bash scripts/ci/test-plan-guard.sh` — stop_if: an existing guard case changes its verdict
  - wave 2:
    - T2 the Lane Matrix and `check-validation.md` name the classes, the policy file and the command-pair rule as the guard enforces them (owner: worker, writes `skills/stages/check/references/{check,check-validation}.md` and their mirrors only) — output: docs that agree with T1 — check: `cd cli && bun test && grep -q -- '--expect violation' ../skills/stages/check/references/check.md` — stop_if: the docs would state a rule the guard does not code
  - phase check: `bash scripts/ci/test-plan-guard.sh` `cd cli && bun test && grep -q -- '--expect violation' ../skills/stages/check/references/check.md`
- phase_slug: `pilot`
  status: in-progress
  - goal: R10, R11 | depends_on: none
  - surfaces: `cli/tests/formal/**`, `scripts/ci/test-formal-pilot.sh`, `.monows/research/tla-ts/README.md`, `cli/package.json`, `cli/bun.lock`; `cli/src/**` only for a bug the pilot finds, with a regression test | avoided: `.github/**`, every other script, `cli/tests/unit/**` except a regression test
  - escalate_when: a tool finds a bug whose fix changes a refusal or a block byte format, or the licence clause of TLA-ts is touched by more than a pilot devDependency.
  - wave 1:
    - T1 tracer: the plan verbs and the merge driver under fast-check, Quint and TLA-ts, each next to a broken variant, and the two script modes (owner: engineer on the strongest tier, writes `cli/tests/formal/_lib/**`, `cli/tests/formal/plan-verbs/**`, `cli/tests/formal/plan-merge/**`, `scripts/ci/test-formal-pilot.sh` only) — output: a pass and a violation per tool per module, the conventions file the triage writers follow, the measured wall time — check: `bash scripts/ci/test-formal-pilot.sh` — stop_if: the run passes 240 s
  - wave 2:
    - T2 triage and checks for `cli/src/plan/**` other than verbs and merge (owner: engineer, writes `cli/tests/formal/plan/**` and one fragment file outside the repository only) — output: one triage row per file, a check and a broken variant per `fits` cell — check: `bash scripts/ci/test-formal-pilot.sh` — stop_if: a `fits` cell cannot be given a broken variant
    - T3 the same for `cli/src/check/**`, `cli/src/paths/**`, `cli/src/transaction/**` (owner: engineer, writes `cli/tests/formal/{check,paths,transaction}/**` and its fragment only) — output: as T2 — check: `bash scripts/ci/test-formal-pilot.sh` — stop_if: as T2
    - T4 the same for `cli/src/installer/**` and `cli/src/cli-installer.ts` (owner: engineer, writes `cli/tests/formal/installer/**` and its fragment only) — output: as T2 — check: `bash scripts/ci/test-formal-pilot.sh` — stop_if: as T2
    - T5 the same for `cli/src/{git,pr,projection,runtime,teamwork}/**` and the root files (owner: engineer, writes `cli/tests/formal/{git,pr,projection,runtime,teamwork,root}/**` and its fragment only) — output: as T2 — check: `bash scripts/ci/test-formal-pilot.sh` — stop_if: as T2
  - wave 3:
    - T6 assemble the note: the triage table, the result rows, the per-tool verdict and the answer on the 10 `test-plan-guard.sh` rows; fix or log each bug found (owner: Lead, writes `.monows/research/tla-ts/README.md` and the bug fixes only) — output: the note and a passing report check — check: `bash scripts/ci/test-formal-pilot.sh --check-report` — stop_if: a bug fix would change a public refusal
  - phase check: `bash scripts/ci/test-formal-pilot.sh` `bash scripts/ci/test-formal-pilot.sh --check-report`

## Log
- 2026-12-21T02:08:18Z — plan — decision — baseline: b11fd3b5996b2b12725f0666dbfdd0fd25aa4f7d bash scripts/ci/test-plan-consumer.sh rc=0
- 2026-12-21T02:09:27Z — plan — decision — baseline: b11fd3b5996b2b12725f0666dbfdd0fd25aa4f7d bash scripts/ci/test-guards.sh rc=0
- 2026-12-21T02:09:40Z — plan — decision — baseline: b11fd3b5996b2b12725f0666dbfdd0fd25aa4f7d cd cli && bun test tests/unit/plan tests/unit/installer rc=1
- 2026-12-21T02:09:57Z — plan — decision — baseline: b11fd3b5996b2b12725f0666dbfdd0fd25aa4f7d cd cli && bun test tests/unit/check rc=0
- 2026-12-21T02:09:59Z — plan — decision — baseline: b11fd3b5996b2b12725f0666dbfdd0fd25aa4f7d cd cli && bun run typecheck rc=0
- 2026-12-21T02:10:45Z — plan — decision — baseline: b11fd3b5996b2b12725f0666dbfdd0fd25aa4f7d cd cli && bun test rc=1
- 2026-12-21T02:12:44Z — plan — decision — baseline: the two rc=1 runs above are one pre-existing failure: baseline.test.ts 'the atomic rename resets the mode' expects 0o644 & ~umask and fails under this shell's umask 0002 (953 pass, 1 fail); under umask 022 the full suite is 954 pass, 0 fail at b11fd3b5; not counted against wave 1
- 2026-12-21T02:13:14Z — plan — decision — base: none → b11fd3b5996b2b12725f0666dbfdd0fd25aa4f7d rc=1 from 6 Log baseline line(s) (zhrn plan base)
- 2026-12-21T02:13:22Z — consumer — start — wave 1 on peers in separate worktrees off b11fd3b5 (owner approved base commit and wave 1 on 2026-12-21)
- 2026-12-21T02:13:22Z — classes — start — wave 1 on peers in separate worktrees off b11fd3b5 (owner approved base commit and wave 1 on 2026-12-21)
- 2026-12-21T02:13:22Z — rungs — start — wave 1 on peers in separate worktrees off b11fd3b5 (owner approved base commit and wave 1 on 2026-12-21)
- 2026-12-21T02:13:22Z — pilot — start — wave 1 on peers in separate worktrees off b11fd3b5 (owner approved base commit and wave 1 on 2026-12-21)
- 2026-12-21T02:13:22Z — plan — decision — TRM: medium: tests exist for every wave-1 surface, the harness reproduces (baseline above), no gate yet; wave 1 runs on engineer peers with an independent verifier on the combined tree
- 2026-12-21T02:13:22Z — plan — decision — peer budget: the t3team lead cap is 4 concurrent peers, so consumer T1, classes T1, classes T2 and pilot T1 started first and consumer T2 and rungs T1 start as slots free; rungs T1 runs on an engineer, not the worker the plan names, at the owner's request for six engineers
- 2026-12-21T02:13:55Z — classes/T1 — done — R5 by peer formal-698587c8-classes-t1: check (umask 022) cd cli && bun test tests/unit/plan rc=0 461 tests 0 fail 1 skip, bun run typecheck rc=0; changed cli/src/plan/{types,block}.ts (PROOF_CLASSES += property,model,proof; grammar comment) and cli/tests/unit/plan/{block,migrate,verbs}.test.ts; red first: 11 new R5 tests failed at b11fd3b5 (448 pass, 12 fail incl. the umask case); completed blocks byte-stable (new suite pins sha256 of all 10); tested source HEAD 3d154f55628fd4457f798f61b863605d49003dfb + cli diff sha256 78fdb0eb20f1c195…; stop_if: not matched
- 2026-12-21T02:13:55Z — classes — decision — open: cli/src/plan/index.ts:9 help text still reads --classes <output,unit,integration>; it is outside the classes T1 write set and display-only, left for the owner or a later phase

## Validation

## Current State and Next Action
- active_phase: consumer, classes, rungs, pilot (wave 1 only)
- lifecycle_status: in-progress
- blockers: none
- open_items: the working seam names in R6 and R7 are adopted as final in § Phases (owner may rename before merge); the owner confirms the reading of "all TypeScript" in R10 (a triage row per `cli/src/` file, checks only where a tool fits, plan verbs and merge driver always); whether one `test-formal-pilot.sh` run over every `fits` cell stays within the 300 s proof limit is unmeasured, so `to-plan` may split it per module; `distilled-eval` is a second active plan (blocked) and `to-plan` expects exactly one; R4 needs a `zhrn` release that carries `plan` for consumer CI (`cli-ci.yml:146-147` says none does); R7 counts changed paths over the whole range, so every phase gated in it inherits the requirement; `quint run` and TLA-ts run under `bun --bun` locally (measured 2026-12-21), the `plan-guard-range` runner itself is still unmeasured
- exact_next_action: integrate the wave-1 peer results (consumer T1/T2, classes T1/T2, rungs T1, pilot T1) one at a time, consumer T2 last and uncommitted, then an independent review of the combined revision
