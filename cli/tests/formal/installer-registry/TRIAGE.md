# Triage fragment: cli/src/installer/registry.ts (pilot, formal-gate T4)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/installer/registry.ts` | fits: register/unregister behave as a set of real paths, symlinks and the pre-rename registry included | none: the registry lock is the mutation lock of cli/src/transaction/plan.ts, which transaction-plan/lock.tlats already models; a second model would restate it | none: the logic is a set over a file; TLA-ts would re-model the set |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/installer/registry.ts` | fast-check | real code and real file system, sampled 100 runs x 2 properties, 8-op sequences over 3 repos and their symlinks: matches the set, non-vacuous | 0.4s | yes | registry-race (fixed, below) |

registry-race: fixed (plan pilot-fixes, R2). `register` and `unregister` used to read the
per-user registry and then rewrite all of it with no lock, outside the per-repo mutation
lock. Two `zhrn install` runs in repos A and B could interleave: A reads [], B reads [],
A writes [A], B writes [B], and A was lost. Both now do the whole read-modify-write, the
fold of the pre-rename registry included, while holding a lock directory beside the
registry (`repos.lock` under the XDG config dir; acquireLock of
cli/src/transaction/plan.ts, so a lock left by a dead process on this host is taken
over), and they write through a temp file and an atomic rename. A held lock is waited
for up to 5 s (`REGISTRY_LOCK_WAIT_MS`); after that the call returns the warning its
callers already print. Check: the unit test "concurrent registers from several
processes lose no entry" in `cli/tests/unit/installer/registry.test.ts`
(`cd cli && bun test tests/unit/installer/registry.test.ts`): six processes register 25
repos each behind a start barrier; before the fix 36 of the 150 rows survived. The race
needs two processes, so no fast-check property holds it; the sequential set property
above still passes under the lock.
