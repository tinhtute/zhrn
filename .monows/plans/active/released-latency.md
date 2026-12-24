---
zhrn-plan: 1
lane: high-risk
base: c06c047033dbd905b2dca7a28e037e1fd01d5332 rc=0
phase: gate
p: gate 1 output,unit,integration	bash scripts/ci/bench-plan-latency.sh --flags-selftest	bash scripts/ci/bench-plan-latency.sh --selftest	cd cli && bun test tests/unit/cli.test.ts && bun run typecheck	bash scripts/ci/test-zhrn-ts.sh --release	grep -A 2 'dependency-name: "tla"' .github/dependabot.yml | grep -qF '>= 1.0.0'
v: gate 1 APPROVED full independent opus 36a1ab3c5921f91c7379873d67d70406f30dc791 1a269eea5a07
---
# The latency gate times the kind of binary a release ships

## Goal
- outcome: the latency gate measures the kind of binary zhrn releases, with a limit that binary can meet, and releases build with `--splitting`
- success_signal: `bash scripts/ci/bench-plan-latency.sh --gate`, run alone on macOS, passes on this code and fails on a copy slowed on purpose
- actors: people who install zhrn; the owner and agents who read the gate
- authority: owner decision 2026-12-24 (25 ms limit, `--splitting` in releases, no bytecode in releases); ADR 0023 decision 6
- requirements:
  - R1: the bench builds with the flags `cli/scripts/release.ts` uses, read from that file | acceptance: `bash scripts/ci/bench-plan-latency.sh --flags-selftest`, which fails when the two lists differ | source: owner decision 2026-12-24
  - R2: the limit over hello is 25 ms, and the 3 ms limit between a 17 KB and a 100 KB plan stays | acceptance: `bash scripts/ci/bench-plan-latency.sh --selftest`, with cases just under and just over 25 ms | source: owner decision 2026-12-24
  - R3: releases build with `--splitting`; two builds with the same output name are byte-identical and every command starts from the built binary | acceptance: `bash scripts/ci/test-zhrn-ts.sh --release` and `cd cli && bun test tests/unit/cli.test.ts` | source: owner decision 2026-12-24
  - R4: the gate passes | acceptance: `bash scripts/ci/bench-plan-latency.sh --gate`, run alone on macOS by the coordinator; not in the proof set, because CI runs proofs again on Ubuntu | source: owner decision 2026-12-24
  - R5: Dependabot never proposes npm `tla` 1.0.0 or later, another author's unrelated package | acceptance: `grep -A 2 'dependency-name: "tla"' .github/dependabot.yml | grep -qF '>= 1.0.0'` | source: coordinator brief 2026-12-24
- non-goals:
  - NG1: bytecode in releases
  - NG2: a new package, or any change under `cli/src/`
  - NG3: a release, a version bump or a workflow edit

## Phases and Verification
- approach: `release.ts --print-build-args` prints the command line the release build runs, and the bench takes its flags from it. Rejected: a second flag list in the bench with a check beside it, which leaves two places to edit.
- risks: `--splitting` breaks a command that loads its module late → a unit test runs every command from a binary built with the release flags; the Linux release binaries do not start → they are built here but not run, the CI release smoke on linux/x64 runs the installer commands; the gate sits close to 25 ms on a busy machine → run it alone.
- seams: existing: `bench-plan-latency.sh --selftest`, `cli/tests/unit/cli.test.ts`, `test-zhrn-ts.sh --release`. New: `bench-plan-latency.sh --flags-selftest`, `release.ts --print-build-args`.
- constraints: no edit under `cli/src/`; the gate itself is never a proof command.
- recovery: revert the commit; released binaries are unaffected until the next release.
- phase_slug: `gate`
  status: in-progress
  - goal: R1, R2, R3, R4, R5 | depends_on: none
  - surfaces: `scripts/ci/bench-plan-latency.sh`, `cli/scripts/release.ts`, `cli/tests/unit/cli.test.ts`, `.github/dependabot.yml` | avoided: `cli/src/**`, `.github/workflows/**`, `AGENTS.md`
  - escalate_when: a command does not start from the split binary, two builds differ, or the gate misses 25 ms on an idle macOS machine.
  - wave 1:
    - T1 release flags from one place, `--splitting`, the 25 ms limit, and their tests (owner: engineer, writes the first three surfaces only) — output: both self-tests and the unit tests pass — check: `bash scripts/ci/bench-plan-latency.sh --flags-selftest` — stop_if: the split build fails or is not deterministic
    - T2 Dependabot ignore rule for `tla` (owner: engineer, writes `.github/dependabot.yml` only) — output: the rule and its reason — check: `grep -A 2 'dependency-name: "tla"' .github/dependabot.yml | grep -qF '>= 1.0.0'` — stop_if: none
  - phase check: `bash scripts/ci/bench-plan-latency.sh --flags-selftest` `bash scripts/ci/bench-plan-latency.sh --selftest` `cd cli && bun test tests/unit/cli.test.ts && bun run typecheck` `bash scripts/ci/test-zhrn-ts.sh --release` `grep -A 2 'dependency-name: "tla"' .github/dependabot.yml | grep -qF '>= 1.0.0'`

## Log
- 2026-12-24T12:48:48Z — gate — start — bench flags from release.ts, --splitting, 25 ms limit
- 2026-12-24T12:48:48Z — gate/T1 — done — flags, limit and release build tests pass; mutations go red: --bytecode in bench_build, a bench flag list without --splitting, REL_LIMIT_MS=15
- 2026-12-24T12:48:48Z — gate/T2 — done — ignore rule for tla >= 1.0.0
- 2026-12-24T12:48:48Z — gate — decision — the Linux release binaries were built on macOS but not run; the smoke step skips outside linux/x64
- 2026-12-24T14:22:26Z — gate — decision — verifier (rw-vlat, opus, independent) APPROVED on c06c0470..36a1ab3c with nine mutations of its own; R4 was run by the coordinator, not the verifier: `bench-plan-latency.sh --gate` alone on macOS arm64 passed (worst verb +22.79 ms of 25), and a copy slowed by 40 ms per start failed on every verb
- 2026-12-24T14:22:26Z — gate — decision — follow-ups, none blocking: a later direct `bun build` call in the bench would pass the flags self-test; `flags_of` drops the value of a flag written as two arguments; the unit test skips `plan gate`, `amend`, `merge`, `close` and `migrate` (the gate run covers all but migrate); comments in cli/src/cli.ts:6 and cli/src/plan/merge.ts:5 still say --bytecode; nothing starts the linux_arm64 binary

## Validation
- 2026-12-24T14:22:26Z — phase `gate` — verdict: APPROVED — mode: full
  - `bash scripts/ci/bench-plan-latency.sh --flags-selftest` — exit 0
  - `bash scripts/ci/bench-plan-latency.sh --selftest` — exit 0
  - `cd cli && bun test tests/unit/cli.test.ts && bun run typecheck` — exit 0; 15 pass, 0 fail
  - `bash scripts/ci/test-zhrn-ts.sh --release` — exit 0, twice; same sha256 for all three binaries both times
  - `grep -A 2 'dependency-name: "tla"' .github/dependabot.yml | grep -qF '>= 1.0.0'` — exit 0
  - scope: on target — 5 files
  - proof_classes: output, unit, integration
  - requirements: R1 met | R2 met | R3 met | R4 met (coordinator's run) | R5 met
  - rollback_point: c06c0470
  - judge: independent
  - judge_model: opus
  - judged_sha: 36a1ab3c5921f91c7379873d67d70406f30dc791
  - proof_gaps: the Linux binaries were built, not run; judge independence is declared, not proven

## Current State and Next Action
- active_phase: gate
- lifecycle_status: in-progress
- blockers: none
- open_items: none
- exact_next_action: close the plan
