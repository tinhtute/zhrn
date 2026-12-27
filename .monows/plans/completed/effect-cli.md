---
zhrn-plan: 1
lane: high-risk
base: 84138afe354f49b049573493e9775c8e981bb442 rc=0
until: merged
roles: owner owner
phase: commands
a: goal 1 yes agent 84138afe354f49b049573493e9775c8e981bb442 0cdc9c3d32d0
p: commands 1 output,unit,integration,property	bash scripts/ci/test-behaviour-list.sh	cd cli && bun test tests/unit/cli.test.ts tests/unit/check tests/unit/git tests/unit/pr	bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only check-risk --only paths-index	bun cli/src/cli.ts check formal --expect violation --violation-exit 10 -- bun --bun cli/tests/formal/check-risk/facts_broken.fc.ts	bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only 'installer-*' --only transaction-plan --only projection-documents	bun cli/src/cli.ts check formal --expect violation --violation-exit 10 -- bun --bun cli/tests/formal/installer-uninstall/roundtrip_broken.fc.ts	bun cli/src/cli.ts check formal --source cli/src/transaction/plan.ts --synced 3adff53449520c2c3f3fe9f087b1ed8b520b27fe873164eeb4d3b6b6725abc36 --expect pass -- bash scripts/ci/test-formal-pilot.sh --only transaction-plan	cd cli && bun tests/replay/panel-base.ts	cd cli && bun tests/replay/commands.ts	bash scripts/ci/test-zhrn-ts.sh --release
v: commands 1 APPROVED full independent opus 5636f88c7d4799b9fdffa4e762171e3bb999c95c b8e4f7670edc
close: 5636f88c7d4799b9fdffa4e762171e3bb999c95c
---
# effect-cli

## Goal
- outcome: every `zhrn` command but `zhrn plan` and `zhrn check formal` is declared once with Effect's command-line package, which parses its arguments and writes its help and usage errors, in place of six hand-written parsers.
- success_signal: every recorded answer that is not a help or usage text is unchanged, and `zhrn plan` starts as fast as before.
- actors: agents and people that run `zhrn check`, `git`, `pr`, `runtime`, `install`, `update` and `uninstall`; the hooks and CI jobs that call them.
- authority: `.monows/research/zhrn-autopilot-fde/prs/01c-packages.md` § effect-cli on branch `feat/full-rewrite`; the owner, 2026-12-27: "Bỏ picomatch, đổi lệnh", an answer to a question that said help texts and exit codes may change; and that this PR merges once an independent reviewer approves and CI is green.
- assumptions:
  - the usage exit code stays 2, although the owner allowed a change: scripts and the recorded cases rely on it, and Effect has announced 2 for itself.
  - `zhrn check formal` keeps its parser, because the plan guard reads the same options with it.
  - 20 to 30 ms more per call is fine for these commands; the latency limit covers `zhrn plan` alone.
- requirements:
  - R1: only help and usage texts differ in the recorded answers, each listed in modules.md, and usage exits 2 | acceptance: `bash scripts/ci/test-behaviour-list.sh` | source: § effect-cli
  - R2: every flag and argument reaches the code of its command, a switch never takes the next argument, and `zhrn plan` never loads Effect | acceptance: `cd cli && bun test tests/unit/cli.test.ts tests/unit/check tests/unit/git tests/unit/pr` | source: § effect-cli, R4 and R9 of the latency work
  - R3: the checks of the domains `risk` and `installer` still pass | acceptance: `bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only check-risk --only paths-index` | source: `.monows/proof-policy.json`
- non-goals:
  - NG1: a change to `zhrn plan` or to what any command does once its arguments are read.
  - NG2: a glob package: the owner dropped picomatch, so `cli/src/paths/index.ts` stays.
  - NG4: Effect in the file lock of `cli/src/installer/registry.ts`: the owner, 2026-12-27: "Bỏ PR khóa file".
  - NG3: publishing a release.

## Phases and Verification
- approach: `cli/src/commands.ts` declares the command tree and each handler imports its own module; `cli.ts` still sends `plan` away first. Rejected: Effect's Bun services for a terminal and files, which no command here uses and which cost 10 ms a call.
- at once: none; files: writer → all.
- agent time: general-purpose, p50 22 min over 7 runs.
- risks: a command ends before its result is in and looks like a success → the exit code is 3 until the command returns its own.
- recovery: revert the commit.
- phase_slug: `commands`
  - goal: R1, R2, R3 | depends_on: none
  - surfaces: `cli/src/**` but `cli/src/plan/**`, `cli/tests/**`, `cli/docs/CONTRACT.md`, `.monows/PROJECT.md`, `.monows/research/tla-ts/README.md`, `.monows/research/zhrn-autopilot-fde/modules.md`, `CHANGELOG.md`
  - escalate_when: an answer that is not a help or usage text changes.
  - tasks:
    - T1 declare the commands and drop the old parsers (owner: writer) — check: `cd cli && bun tests/replay/commands.ts` — stop_if: a command exits 0 without its result

## Log
- 2026-12-27T09:08:30Z — commands — decision — the owner answered "Bỏ picomatch, đổi lệnh" and "Bỏ PR khóa file" on 2026-12-27, so rewrites 6 and 7 of the package list are not built and this is the last package PR
- 2026-12-27T09:08:47Z — commands — decision — correction of the line before: the package rewrites that are not built are 3 (glob-picomatch) and 6 (effect-lock); this one is 7
- 2026-12-27T09:52:03Z — commands — decision — review at 6e71dbb5: -v after a command printed the version and exited 0 with nothing run, so a check looked passed; the version is now printed for zhrn -v alone, and help beside real arguments exits 2; tests hold both and the exit code 3 of a command that ends early

## Validation
- 2026-12-27T10:06:41Z — phase `commands` — verdict: APPROVED — mode: full
  - `bash scripts/ci/test-behaviour-list.sh` — exit 0
  - `cd cli && bun test tests/unit/cli.test.ts tests/unit/check tests/unit/git tests/unit/pr` — exit 0
  - `bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only check-risk --only paths-index` — exit 0
  - `bun cli/src/cli.ts check formal --expect violation --violation-exit 10 -- bun --bun cli/tests/formal/check-risk/facts_broken.fc.ts` — exit 0
  - `bun cli/src/cli.ts check formal --expect pass -- bash scripts/ci/test-formal-pilot.sh --only 'installer-*' --only transaction-plan --only projection-documents` — exit 0
  - `bun cli/src/cli.ts check formal --expect violation --violation-exit 10 -- bun --bun cli/tests/formal/installer-uninstall/roundtrip_broken.fc.ts` — exit 0
  - `bun cli/src/cli.ts check formal --source cli/src/transaction/plan.ts --synced 3adff53449520c2c3f3fe9f087b1ed8b520b27fe873164eeb4d3b6b6725abc36 --expect pass -- bash scripts/ci/test-formal-pilot.sh --only transaction-plan` — exit 0
  - `cd cli && bun tests/replay/panel-base.ts` — exit 0
  - `cd cli && bun tests/replay/commands.ts` — exit 0
  - `bash scripts/ci/test-zhrn-ts.sh --release` — exit 0
  - proof_classes: output, unit, integration, property
  - judge: independent
  - judge_model: opus
  - judged_sha: 5636f88c7d4799b9fdffa4e762171e3bb999c95c
  - review: three rounds by an independent agent; help and version no longer exit 0 beside real arguments; 507 calls compared with the version before; CI 14 of 14 green
  - requirements: R1 to R3 met
  - rollback_point: 84138afe354f49b049573493e9775c8e981bb442
