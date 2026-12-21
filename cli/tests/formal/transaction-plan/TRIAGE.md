# Triage fragment: cli/src/transaction/plan.ts (formal-gate wave 2, T3)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/transaction/plan.ts` | fits: real op lists run in a temp dir, so rollback can be checked file by file | fits: backup, apply and reverse restore are a small state machine | fits: the mkdir mutation lock is a two-process mutual-exclusion model |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/transaction/plan.ts` | fast-check | real code, sampled 200 runs of 0-5 ops (write, remove, mkdir, copy, rename) over a 5-path tree: a failed plan without reported rollback failures leaves the same files and bytes | 0.1s | yes | rollback-dirs, trailing-slash |
| `cli/src/transaction/plan.ts` | quint | hand model, simulated 2000 samples x 4 steps: two ops on distinct targets, abort after any step, a failed plan leaves the files as they were | 0.6s | yes | none |
| `cli/src/transaction/plan.ts` | tla-ts | hand model, exhaustive over two processes, 12 states: the atomic mkdir lock gives mutual exclusion | 0.6s | yes | orphan-lock |

The fast-check repros are `bugProps` in plan.props.ts. They are not part of the pass
check, and each one fails on the real code today (exit 10). From cli/:

    bun --bun -e "import * as m from './src/transaction/plan'; import { bugProps } from './tests/formal/transaction-plan/plan.props'; import { runProps } from './tests/formal/_lib/fc'; for (const [k, p] of Object.entries(bugProps(m))) console.log(k, await runProps({ [k]: p }, 200))"

rollback-dirs (`rollbackKeepsTree`): a rollback removes only the leaf of a mkdir
(cli/src/transaction/plan.ts:253) and never records the parent directories that
ensureParent creates for write, copy and rename (plan.ts:197-198). So a failed plan
leaves directories behind. Root with file `f`, ops `[copy f -> h/z, mkdir f/q]`: the
plan fails, and `h/` remains. That is why the pass property compares files only.

trailing-slash (`oneOpPerTarget`): validatePlan deduplicates targets after `normalize`,
which keeps a trailing separator (plan.ts:188). So `f` and `f/` count as two targets.
Root with file `f`, ops `[write f "1", remove f/]`: the plan succeeds and `f` is gone,
but `[write f, remove f]` is refused. The callers are internal (installer install,
update, uninstall), so the impact is latent.

orphan-lock: acquireLock (plan.ts:280-291) never recovers a stale lock. If a run is
killed between acquire and release, or the `owner` write at plan.ts:284 fails, then
`.zhrn/mutation.lock` stays, and every later run is refused until someone deletes it by
hand (only legacy.ts:102's message says so). The model leaves the crash out (see
lock.tlats). Adding a Crash action breaks the invariant `lock => some process is
mutating` (checked in the stage-A triage, exit 12).

Minor: a successful transaction in a repo with no `.zhrn/` leaves an empty `.zhrn/`
behind (plan.ts:351-356 removes only the recovery dirs).
