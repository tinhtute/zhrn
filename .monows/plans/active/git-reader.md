---
zhrn-plan: 1
lane: high-risk
base: 4b5300f77dcdcda5906964414f095a06691f59e7 rc=0
phase: reader
p: reader 1 output,unit,integration,property	cd cli && bun run typecheck && bun test tests/unit/plan/gitread.test.ts	bash scripts/ci/test-plan-guard.sh	cd cli && bun --bun tests/formal/plan-gitread/gitread.fc.ts	bash scripts/ci/test-formal-pilot.sh --check-report
---
# zhrn plan reads git through one long-running git process

## Goal
- outcome: `zhrn plan` reads blobs and revisions through one `git cat-file --batch-command`, in a module about a third of the size, with the answers of the reader it replaces
- success_signal: the guard gives the same output and exit code before and after over every plan commit of this repository, and no verb gets slower by more than 1 ms
- actors: people and agents who run `zhrn plan`; the pre-commit hook and CI, which run `zhrn plan guard`
- authority: coordinator brief 2026-12-24 (package survey, item 1)
- requirements:
  - R1: the same answers as git in a plain repository, a linked worktree, with GIT_INDEX_FILE set as in a pre-commit hook, and with sha256 objects, reftable, a split index and packs with alternates | acceptance: `cd cli && bun test tests/unit/plan/gitread.test.ts` | source: coordinator brief 2026-12-24
  - R2: the same answers for paths with spaces, quotes, newlines and bytes that are not UTF-8, for missing, submodule and symlink entries, and for blobs with NUL bytes or of several MB | acceptance: the same test file | source: coordinator brief 2026-12-24
  - R3: every failure of the git process is an error, never "no such object", and the guard refuses: git missing, git older than 2.36 (with a message that says so), a killed child, a short read, a malformed header | acceptance: the same test file, one case per failure | source: coordinator brief 2026-12-24
  - R4: the command never exits in the middle of a read, and no git process outlives it after success, refusal, SIGTERM or SIGKILL | acceptance: the same test file | source: coordinator brief 2026-12-24
  - R5: `mergeBase` equals `git merge-base` on generated histories | acceptance: `cd cli && bun --bun tests/formal/plan-gitread/gitread.fc.ts` | source: coordinator brief 2026-12-24
  - R6: guard with proofs and `plan new` are not slower by more than 1 ms | acceptance: both builds timed in one loop, by hand; not in the proof set, because the number depends on the machine | source: coordinator brief 2026-12-24
- non-goals:
  - NG1: a new package
  - NG2: other changes to `cli/src/plan/verbs.ts` or `guard.ts`, which another branch rewrites
  - NG3: support for git older than 2.36 in the commands that start the process

## Phases and Verification
- approach: git parses its own index, refs, packs and objects; the module keeps the line protocol, the process life and the failure handling. `plan new` and the other verbs read only HEAD, so a detached HEAD or a loose branch file is read from disk without a process. `mergeBase` follows first parents through the open process and starts `git merge-base` only when that does not find the answer. Rejected: a git library as a package, and one git process per read, which is slower.
- risks: the runtime exits while a read is pending and the guard passes → the process is held while a read is pending, and a killed git makes the guard exit non-zero in a test; a held process keeps the command from ending → it is let go when idle, and a test waits for the exit; git keeps the index it read first → the process restarts when the index file changed.
- seams: existing: `createGitReader`, `zhrn plan guard`. New: `readHead`.
- constraints: `createGitReader` keeps its signature, minus the `trace` option only tests used.
- recovery: revert the commit; no stored data changes.
- phase_slug: `reader`
  status: in-progress
  - goal: R1, R2, R3, R4, R5, R6 | depends_on: none
  - surfaces: `cli/src/plan/gitread.ts`, one call in `cli/src/plan/verbs.ts`, `cli/tests/unit/plan/gitread.test.ts`, `cli/tests/formal/plan-gitread/**`, two rows of `.monows/research/tla-ts/README.md` | avoided: `cli/src/plan/guard.ts`, `AGENTS.md`, `CHANGELOG.md`
  - escalate_when: an answer differs from the reader at the base, or guard with proofs gets slower by more than 1 ms.
  - wave 1:
    - T1 the reader, its tests and its property check (owner: engineer, writes the surfaces only) — output: the tests pass, and each failure test fails without its handling — check: `cd cli && bun test tests/unit/plan/gitread.test.ts` — stop_if: the module is not clearly smaller at equal speed
  - phase check: `cd cli && bun run typecheck && bun test tests/unit/plan/gitread.test.ts` `bash scripts/ci/test-plan-guard.sh` `cd cli && bun --bun tests/formal/plan-gitread/gitread.fc.ts` `bash scripts/ci/test-formal-pilot.sh --check-report`

## Log
- 2026-12-24T15:04:10Z — reader — decision — the smallest git for the plan commands moves from 2.31 (rev-parse --path-format=absolute, the newest feature the CLI used; no file declared a minimum) to 2.36 (cat-file --batch-command)
- 2026-12-24T15:04:10Z — reader — decision — resolve() of a full id or a ref whose object is missing is now null; the reader at the base gave the id back unchecked
