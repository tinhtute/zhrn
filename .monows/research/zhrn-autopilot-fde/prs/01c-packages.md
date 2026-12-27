# PR 1c and the package rewrites

> Written by the lead on 2026-12-24 against `2eeffd6c`, after the owner chose to use Effect and other well-known packages in place of zhrn's own code. The numbers come from samples in a scratch copy. `to-plan` settles the tasks and owners. Files marked (new) do not exist yet.
>
> **Old record, 2026-12-27: do not run these steps again.** PR 1c is merged (#454), and so are the rewrites that were kept (#493 to #498). The owner dropped two: `glob-picomatch` (3) and `effect-lock` (6). `paths/index.ts` stays hand-written and `installer/registry.ts` keeps its own lock; the reasons are in [../modules.md](../modules.md), "Verdicts". The text below still describes both as planned.

All are `lane: high-risk` and need an independent judge. PR 1c runs beside 1b. The others are module rewrites: they come after 3c, one PR each, and must pass the list from 1b.

---

## What replaces what

| Own code today | Replaced by | Condition |
|---|---|---|
| `plan/gitread.ts` (607 code lines; the sample has 65) | one long-running `git cat-file --batch-command`, no package | needs git 2.36 or newer |
| `check/panel.ts` (555; the sample has 81) | Effect `Schema` | the reason text for a malformed report changes to `bad report: …` |
| the two timeout runners, in `check/proof.ts` and `check/formal.ts` | `effect/process` | keep exit 128+signal (143 after SIGTERM); the sample gives 130 |
| the glob matcher in `paths/index.ts` (about 370) | ~~`picomatch`~~ dropped 2026-12-27 | patterns such as `!(…)` and `@(…)` are refused first |
| lock, wait and retry | ~~Effect core, around zhrn's own lock functions~~ dropped 2026-12-27 | in `zhrn plan`, only if the latency gate passes with it |
| flag parsing in `check`, `git`, `pr` and the installer | `effect/cli` | never in `zhrn plan`, which keeps its own parsing |

Code lines leave out blanks and comments. Together these take about 1,500 lines out of `cli/src`, from 11,094 to about 9,600. That is an estimate: the samples are smaller than finished code, and three of them (panel, runner, CLI) were run but not type-checked.

**Runtime dependencies**, the first ones zhrn gets: `effect` and `@effect/platform-bun`, both exactly 4.2.2, and `picomatch` 4.0.7 (dropped 2026-12-27). All three are MIT. The exact pin matters because `effect/cli` and `effect/process` are marked unstable and may change in a minor version.

**Tools for development and CI:** `knip`, `shellcheck` and, least urgent, `actionlint`. They go in with PR 3c.

**Not used**

- Effect's `Glob` is experimental and gave different answers on the invented patterns.
- `es-git` failed 4 of the 7 repository layouts: `GIT_INDEX_FILE`, sha256, reftable and split index.
- `simple-git`, `isomorphic-git`, `zod`, `valibot`, `arktype`, `neverthrow`, `proper-lockfile` and `commander` are not needed beside the choices above.
- Stryker's Bun runner fails with TypeScript 7. Look again when it supports it.

---

## PR 1c

SLUG: released-latency | outcome: the latency gate measures the kind of binary zhrn releases, with a limit that binary can meet | success_signal: the gate passes on today's code and fails on a copy slowed on purpose

**Why.** The gate builds with `--bytecode`. Releases don't: ADR 0023, decision 6, forbids it, and `cli/tests/unit/cli.test.ts` checks that. So the 15 ms limit has never been measured on what people install, and today's code misses it there.

REQUIREMENTS
- R1: the bench builds with the flags `cli/scripts/release.ts` uses, read from one place. | acceptance: `bash scripts/ci/bench-plan-latency.sh --flags-selftest` (new), which fails when the two differ
- R2: the limit over hello is 25 ms. The 3 ms limit between a 17 KB and a 100 KB plan stays. | acceptance: `bash scripts/ci/bench-plan-latency.sh --selftest`, with cases just under and just over 25 ms
- R3 (only on the owner's yes): releases build with `--splitting`, so each command loads only its own code. | acceptance: `bash scripts/ci/test-zhrn-ts.sh --release`, plus one run of every command from the built binary
- R4: the gate passes. | acceptance: `bash scripts/ci/bench-plan-latency.sh --gate`, run alone on macOS. Don't cite it in a `v:` line, because CI runs those again on Ubuntu.

NON-GOALS: bytecode in releases; adding a package.

**Measured on 2026-12-24**, macOS, release flags without bytecode. The slowest line is `plan guard` with proofs: p95 over hello, proof floor taken off, lowest and highest of both plan sizes.

| Build | Release flags today | With `--splitting` |
|---|---|---|
| today's code | 20.3 to 26.1 ms | 18.1 to 19.5 ms |
| new git reader | 24.5 to 30.7 ms | 22.5 to 23.3 ms |
| today's code, Effect core in `zhrn plan` | 27.2 to 28.9 ms | 20.5 to 21.7 ms |
| new git reader and Effect core in `zhrn plan` | 34.2 to 37.1 ms | 25.0 to 27.0 ms |

- Each cell has two to four runs, so a small difference means little.
- Under 25 ms with `--splitting`: the new reader, or Effect core. Not both. The reader goes in, and Effect stays out of `zhrn plan` until the gate passes with it.
- The new reader makes the plain guard and `plan next` faster, but `plan new` and the guard with proofs about 4 ms slower.
- An earlier sample showed no cost for Effect core. It was wrong: that binary held only the plan code.

RISKS
- Without `--splitting`, today's code reached 26.1 ms once, so the gate would fail now and then before any rewrite.
- The new reader leaves less than 3 ms under the limit, so the gate may fail now and then on a busy machine.
- `--splitting` was tried on macOS only, with `plan`, `check --help` and `--version`. The Linux builds are not tested.
- Bun 1.4.1 crashed when it built Effect behind a dynamic import with `--bytecode`. Without bytecode it builds.

---

## The rewrites, in order

1. **`git-reader`.** Same answers in the 7 repository layouts and on the plan replay. The git process must be held open while a read is pending and let go when idle, or the CLI exits in the middle of a read. Start it when the reader is created; a sample that started it at the first read failed even the bytecode gate.
2. **`glob-refusal`.** An intended change, so it has its own PR: a pattern with `!(`, `@(`, `?(`, `+(` or `*(` is refused with a clear message.
3. **`glob-picomatch`.** *Dropped 2026-12-27.* Options: `{ dot: true, bash: true, nobrace: true, noextglob: true, nonegate: true }`. These gave 0 differences from today's matcher in 103,540 comparisons, with the refused patterns left out.
4. **`panel-schema`.** Return the raw report after it passes the schema; the decoded value drops extra keys and changes their order. The sample agreed with today's code on 11 of 11 cases. The new reason text is an intended change: it goes in the list of allowed differences, in its own PR.
5. **`proof-runner`.** Cases to keep: merged output, exit code, missing command, SIGKILL, a timeout that leaves no orphan, and a child that ignores SIGTERM and is killed after 3 s.
6. **`effect-lock`.** *Dropped 2026-12-27.* Outside `zhrn plan` first. Inside it only under the condition above.
7. **`effect-cli`.** Last, because `effect/cli` is the least stable part. Its help and usage text differ from today's, and so may its usage exit code: 1 in 4.2.2, and Effect has announced 2. Those are intended changes and need the owner's yes first.

## Sources

- https://effect.website/blog/releases/effect/40
- https://effect.website/blog/this-week-in-effect/148
- https://envsec.dev/blog/building-a-cli-with-effect-4
- https://git-scm.com/docs/git-cat-file
