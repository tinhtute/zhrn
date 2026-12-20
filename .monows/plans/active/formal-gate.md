---
status: active
lane: high-risk
---
# Formal gate: consumer fixes, formal proof classes, pilot on zhrn

## Goal
- outcome: `zhrn plan guard` gates formal checks by what it can verify itself, and a consumer repository can run the high-risk lane: the guard accepts three formal proof classes and, on paths a repository declares, refuses a gate that lacks a pass/violation command pair; a consumer closes a high-risk plan without adding a file; a pilot on zhrn's own plan verbs and merge driver shows which formal tool catches a real bug.
- success_signal: every acceptance command below exits 0 on a bare checkout whose only setup is `bun install` in `cli/`, each within the 300 s proof limit; `.monows/research/formal-verification/pilot.md` holds the pilot table; every phase's last gate line is mode `full`, judge `independent`, judge model `opus`.
- actors: the owner (decides, reviews always-review paths); coding agents that run the stages; consumer repositories that install `zhrn` and its hooks.
- authority: owner decisions of 2026-12-19 and 2026-12-20 (three grill rounds) recorded in `.monows/research/formal-verification/README.md` § Decided and `.monows/research/zhrn-verification/README.md`; the two architect reports `adr-proof-classes.md` and `adr-consumer-models.md` in `.monows/research/formal-verification/`; findings F1, F2, F3 and L1 in the verification note. This plan supersedes "one combined plan" (2026-12-19) and "install writes a default models.json" (2026-12-20): see NG1, NG2 and R1.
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
  - R10: for the plan verbs and for the merge driver, a fast-check model-based test, a Quint specification run with `quint run`, and a TLA-ts check each run from this repository with devDependencies only, each next to a broken variant that the tool must report as a violation; a tool that cannot run with the `plan-guard-range` job's toolchain is run locally and marked local-only, not put in a proof | acceptance: `bash scripts/ci/test-formal-pilot.sh` | source: owner grill 2026-12-19 (pilot on plan verbs and merge driver); grill round 1 (all three tools, TLA-ts licence accepted for a pilot), round 2 (proofs use bun-installed tools only)
  - R11: `.monows/research/formal-verification/pilot.md` has one table row per module and tool with its coverage label, runtime, whether it runs in CI, and each bug found with a repro; it states per tool whether it caught a real bug and whether one model can replace the 10 `test-plan-guard.sh` rows of `scripts/ci/plan-invariants.tsv`; every bug found is fixed with a regression test in this plan or logged as a `decision` | acceptance: `bash scripts/ci/test-formal-pilot.sh --check-report` | source: owner grill 2026-12-19 (criterion: catches a real bug; table per module; fix in the same work)
- non-goals:
  - NG1: the `create-formal` skill and the onboard `formal` row; they are the next plan, written after the pilot reports.
  - NG2: repository slimming (L2, L3, L4, L5) and hook chaining (F4).
  - NG3: a new CI workflow or job in this repository, or a toolchain change to `.github/workflows/cli-ci.yml` (no JDK setup).
  - NG4: writing `models.json`, a policy file or any formal artifact into a consumer; the managed set grows only by the CI workflow template of R4.
  - NG5: TLA-ts beyond a pilot devDependency in `cli/`: no bundling, no default, no install into a consumer.
  - NG6: JVM-based checkers (TLC, `quint verify`, Apalache) as plan proofs; they run locally and only the result enters the pilot note.
  - NG7: proving that a wrapped command is a real checker, or checking a change to a covered path that no plan gates; both stay stated enforcement gaps.
  - NG8: more than one session on the pilot (R10, R11).
  - NG9: merging the pull request, tagging a release, or touching `.monows/plans/completed/`.

## Phases and Verification
- approach: not-planned

## Log

## Validation

## Current State and Next Action
- active_phase: none
- lifecycle_status: planned
- blockers: none
- open_items: the owner refines the Goal before `to-plan` (stated 2026-12-20); `to-plan` confirms the two working seam names in R6 and R7; `AGENTS.md` carries an uncommitted change of unknown origin that R9 must not overwrite; the 2026-12-19 grill asked for a triage table over all of zhrn's TypeScript and a note under `.monows/research/tla-ts/`, while R10 and R11 cover two modules and write `formal-verification/pilot.md`, so the owner picks one; `distilled-eval` is a second active plan (blocked) and `to-plan` expects exactly one; R4 needs a `zhrn` release that carries `plan` for consumer CI (`cli-ci.yml:146-147` says none does); R7 counts changed paths over the whole range, so every phase gated in it inherits the requirement; whether `quint run` and TLA-ts run on the `plan-guard-range` toolchain is unconfirmed
- exact_next_action: to-plan
