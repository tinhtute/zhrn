---
zhrn-plan: 1
lane: high-risk
base: e05234409633e599738ac28c0e34bc85e37dd8be rc=3
until: pr
roles: owner owner
phase: notice-pin
phase: proof-timeout
phase: git-helper
after: git-helper proof-timeout
a: goal 1 yes owner e05234409633e599738ac28c0e34bc85e37dd8be a22764110cce
p: notice-pin 1 output	grep -q test-notice-pin.sh .github/workflows/skills-ci.yml	grep -q test-notice-pin.sh AGENTS.md	bash scripts/ci/test-notice-pin.sh
p: proof-timeout 1 unit,integration,model	cd cli && bun test tests/unit/plan/proof-timeout.test.ts	bash scripts/ci/test-guards.sh	bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only run-flow --only 'plan-*'	bun cli/src/cli.ts check formal --expect violation --violation-exit 10 -- bun --bun cli/tests/formal/run-flow/flow_broken.fc.ts
p: git-helper 1 output,unit,integration,property,model	! grep -rnE "spawn(Sync)?\(\s*\[?.git." cli/src --include=*.ts | grep -v -e ^cli/src/git/run.ts: -e cat-file	bash scripts/ci/test-behaviour-list.sh	bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only run-flow --only 'plan-*'	bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only 'installer-*' --only transaction-plan --only projection-documents	bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only check-risk --only paths-index
---
# Fix the P1 and P2 findings

## Goal
- outcome: a timed-out pre-commit proof leaves no process of its own running; the NOTICE attribution check runs in CI; every one-shot git call in cli/src goes through one helper with the same behaviour as today
- success_signal: each requirement's acceptance command passes, and `cd cli && bun test` and `bash scripts/ci/test-behaviour-list.sh` stay green
- actors: the owner committing in this repo; agents whose commits run the pre-commit guard; CI
- authority: owner decisions of 2026-12-29 (one plan, three phases, one PR each; #3 keeps behaviour; stop at PR); findings #1-#3 of .monows/research/findings.md
- assumptions: the long-lived `git cat-file --batch-command` reader in cli/src/plan/gitread.ts stays as it is, since it is a stream and not a one-shot call; the helper must not import Effect, so the latency-gated `zhrn plan` path keeps its cost; test-notice-pin.sh passes at HEAD, so wiring it adds no repair
- requirements:
  - R1: when a proof run by the pre-commit guard exceeds its limit, the guard kills the proof's whole process group, and a background child of the proof is gone when runProof returns | acceptance: `cd cli && bun test tests/unit/plan/proof-timeout.test.ts` `bash scripts/ci/test-guards.sh` | source: finding #1
  - R2: CI job `validate-skills` runs scripts/ci/test-notice-pin.sh, and AGENTS.md lists it as a [CI] gate | acceptance: `grep -q test-notice-pin.sh .github/workflows/skills-ci.yml` `grep -q test-notice-pin.sh AGENTS.md` `bash scripts/ci/test-notice-pin.sh` | source: finding #2
  - R3: every one-shot git spawn in cli/src goes through cli/src/git/run.ts, each caller naming its own exit-code and env handling, with recorded behaviour unchanged | acceptance: `! grep -rnE "spawn(Sync)?\(\s*\[?.git." cli/src --include=*.ts | grep -v -e ^cli/src/git/run.ts: -e cat-file` `bash scripts/ci/test-behaviour-list.sh` | source: finding #3
- non-goals:
  - NG1: no change to what any caller does with git env or exit codes (owner chose "keep behaviour")
  - NG2: findings #4-#9 (P3) stay in the table
  - NG3: no change to cli/src/check/child.ts or its Effect runner

## Phases and Verification
- approach: three independent PRs, smallest first. notice-pin wires an already green check into the existing `validate-skills` job. proof-timeout runs the guard's proof in its own process group and kills the group on timeout (SIGTERM, then SIGKILL), keeping `runProof` synchronous if a path portable to Linux and macOS exists, else making it async at its two call sites (guard.ts:326, :1128). git-helper adds cli/src/git/run.ts (node and Bun only, no Effect) and moves the 11 one-shot call sites one module at a time, each passing its own env and exit-code options. Rejected: importing cli/src/check/child.ts into src/plan (Effect is banned from the latency-gated path); `setsid` (absent on macOS); unifying behaviour (owner chose to keep it)
- risks: proof-timeout breaks the guard → every commit blocked; mitigation: the test lands red first, test-guards.sh and the run-flow formal checks gate it, revert is one commit. git-helper changes an env or exit code by accident → frozen answers and behaviour-list replay catch it; stop and keep the original call where a caller's behaviour cannot be expressed as an option
- constraints: `zhrn plan` latency gate (`bash scripts/ci/bench-plan-latency.sh --gate`) must not regress; cli/src size gate in test-behaviour-list.sh
- recovery: each phase is its own branch and PR from master; a failed phase is dropped without touching the others
- seams: GuardDeps.runProof (existing, guard.ts:121); the exported git helper of cli/src/git/run.ts (new, approved by the owner's #3 choice); the recorded command answers of tests/replay
- at once: wave 1 notice-pin and proof-timeout in parallel; git-helper after proof-timeout (both edit guard.ts); files: worker → .github/workflows/skills-ci.yml, AGENTS.md; engineer → cli/src/plan/guard.ts, cli/tests/unit/plan/proof-timeout.test.ts; engineer → cli/src/git/run.ts and the 9 caller modules
- agent time: engineer p50 47.0 min over 6 runs; worker too few runs; longest path proof-timeout → git-helper
- phase_slug: `notice-pin`
  status: planned
  - goal: R2 | depends_on: none
  - surfaces: .github/workflows/skills-ci.yml, AGENTS.md | avoided: scripts/ci/test-notice-pin.sh, NOTICE.md
  - escalate_when: the script fails in CI but passes locally
  - wave 1:
    - T1 add a `validate-skills` step running test-notice-pin.sh and a [CI] line in AGENTS.md Gate Commands (owner: worker, writes skills-ci.yml, AGENTS.md only) — output: the step and gate line — check: `bash scripts/ci/test-notice-pin.sh` — stop_if: the job's checkout-untouched step fails
  - phase check: `grep -q test-notice-pin.sh .github/workflows/skills-ci.yml` `grep -q test-notice-pin.sh AGENTS.md` `bash scripts/ci/test-notice-pin.sh`
- phase_slug: `proof-timeout`
  status: planned
  - goal: R1 | depends_on: none
  - surfaces: cli/src/plan/guard.ts runProof, cli/tests/unit/plan/proof-timeout.test.ts | avoided: cli/src/check/child.ts, cli/src/plan/verbs.ts runProof
  - escalate_when: no portable way exists and the async change reaches more than the two call sites
  - wave 1:
    - T1 write proof-timeout.test.ts: a proof that starts a background `sleep` and records its pid, run with a short limit through defaultGuardDeps; assert code 124 and the pid is gone (owner: engineer, writes the test only) — output: test fails at HEAD — check: `cd cli && bun test tests/unit/plan/proof-timeout.test.ts` — stop_if: the test passes at HEAD
  - wave 2:
    - T2 make runProof start the proof in its own group and kill the group on timeout (owner: engineer, writes cli/src/plan/guard.ts only) — output: T1 green — check: `bash scripts/ci/test-guards.sh` — stop_if: latency gate regresses
  - phase check: `cd cli && bun test tests/unit/plan/proof-timeout.test.ts` `bash scripts/ci/test-guards.sh` `bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only run-flow --only 'plan-*'` `bun cli/src/cli.ts check formal --expect violation --violation-exit 10 -- bun --bun cli/tests/formal/run-flow/flow_broken.fc.ts`
- phase_slug: `git-helper`
  status: planned
  - goal: R3 | depends_on: proof-timeout
  - surfaces: cli/src/git/run.ts (new); callers in plan/guard.ts, plan/gitread.ts, plan/verbs.ts, plan/merge.ts, pr/may-merge.ts, git/group.ts, check/worktree.ts, check/risk.ts, installer/consumer.ts, installer/commands.ts | avoided: the cat-file stream in plan/gitread.ts, any caller's env or exit-code semantics
  - escalate_when: a caller's behaviour cannot be kept through an option
  - wave 1:
    - T1 add cli/src/git/run.ts with unit tests for its options (owner: engineer, writes cli/src/git/run.ts and cli/tests/unit/git/run.test.ts only) — output: helper and tests green — check: `cd cli && bun test tests/unit/git/run.test.ts` — stop_if: it needs Effect
  - wave 2:
    - T2 move the 11 call sites to the helper, one module per commit (owner: engineer, writes the caller modules only) — output: R3 grep finds nothing — check: `bash scripts/ci/test-behaviour-list.sh` — stop_if: a frozen answer changes
  - phase check: `! grep -rnE "spawn(Sync)?\(\s*\[?.git." cli/src --include=*.ts | grep -v -e ^cli/src/git/run.ts: -e cat-file` `bash scripts/ci/test-behaviour-list.sh` `bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only run-flow --only 'plan-*'` `bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only 'installer-*' --only transaction-plan --only projection-documents` `bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only check-risk --only paths-index`

## Log

## Validation

## Current State and Next Action
- active_phase: none
- lifecycle_status: planned
- blockers: none
- open_items: none
- exact_next_action: work full phase notice-pin
