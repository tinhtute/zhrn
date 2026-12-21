# Triage fragment: cli/src/transaction/plan.ts (formal-gate wave 2, T3)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/transaction/plan.ts` | fits: real op lists run in a temp dir, so rollback can be checked file by file | fits: backup, apply and reverse restore are a small state machine | fits: the mkdir mutation lock, its crash and its takeover are a three-process mutual-exclusion model |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/transaction/plan.ts` | fast-check | real code, sampled 200 runs of 0-5 ops (write, remove, mkdir, copy, rename) over a 5-path tree: a failed plan without reported rollback failures leaves the same files, bytes and directories, and `f` with `f/` in one plan is refused | 0.6s | yes | rollback-dirs, trailing-slash (both fixed, below) |
| `cli/src/transaction/plan.ts` | quint | hand model, simulated 2000 samples x 4 steps: two ops on distinct targets, abort after any step, a failed plan leaves the files as they were | 0.6s | yes | none |
| `cli/src/transaction/plan.ts` | tla-ts | hand model, exhaustive over three processes with crash and takeover, 221 states: mutual exclusion, a live holder keeps its lock, no process is refused by a dead holder | 0.5s | yes | orphan-lock (fixed, below) |

All three bugs are fixed (plan pilot-fixes, R2). Each strict property is now part of the
pass check that `bash scripts/ci/test-formal-pilot.sh` runs, and each has a unit test in
`cli/tests/unit/transaction/plan.test.ts` (`cd cli && bun test tests/unit/transaction`).

rollback-dirs: fixed. A rollback used to remove only the leaf of a mkdir and never the
parent directories that write, copy, rename and a recursive mkdir create, so a failed
plan left directories behind (root with file `f`, ops `[copy f -> h/z, mkdir f/q]`: `h/`
remained). Each operation now records every directory it creates (`makeDirs`), and the
rollback removes them innermost first right after it restores that operation's target,
only when they are empty. Check: `rollbackKeepsTree` in plan.props.ts (pass check
`plan.fc.ts`); unit tests under "rollback removes the directories the plan created".

trailing-slash: fixed. validatePlan used to deduplicate targets after `normalize`, which
keeps a trailing separator, so `[write f "1", remove f/]` passed and deleted `f`. The
target now loses its trailing separators and the refusal is keyed by the resolved path.
Check: `oneOpPerTarget` in plan.props.ts (pass check `plan.fc.ts`); unit tests under
"one operation per target".

orphan-lock: fixed. acquireLock never recovered a stale lock: a run killed between
acquire and release left `.zhrn/mutation.lock`, and every later run was refused until
someone deleted it by hand. The lock directory now holds one entry whose name records
the holder, `owner.<pid>.<lock id>.<host tag>`. A lock whose entry names this host and a
pid no process has (`process.kill(pid, 0)` gives ESRCH) is taken over with one rename of
that entry to the new holder's name: of several contenders one rename finds the old
name, the others are refused, and a lock taken meanwhile has another name. Every other
lock still refuses: a live pid, a pid that may not be signalled, another host, an empty
lock directory, an entry in the old `owner` format, more than one entry. Check:
`noOrphan`, `mutex` and `holderKeepsLock` in lock.tlats, with a crash step and the
two-step takeover; the broken variant renames blindly and fails. The model with
`TAKEOVER = false` is the code before the fix and fails `noOrphan` (exit 12). Unit tests
under "a mutation lock left by a dead process": a writer killed with SIGKILL while it
holds the lock (real code, child process), and eight processes contending for one dead
lock, of which exactly one wins.

Left open: a run killed between the mkdir of the lock and the write of its owner entry
leaves an empty lock directory, which is refused until someone deletes it (no clock or
lease is used). A takeover frees the lock only; the dead run's half-applied files stay,
with its backups under `.zhrn/recovery/`.

Minor: a successful transaction in a repo with no `.zhrn/` leaves an empty `.zhrn/`
behind (executeTransaction removes only the recovery dirs).
