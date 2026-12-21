# Triage fragment: cli/src/installer/registry.ts (pilot, formal-gate T4)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/installer/registry.ts` | fits: register/unregister behave as a set of real paths, symlinks and the pre-rename registry included | none: two zhrn runs in different repos do interleave on this per-user file, with no lock (registry-race, below); a model would only restate that race, and there is no lock for a pass check to hold | none: the logic is a set over a file; TLA-ts would re-model the set |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/installer/registry.ts` | fast-check | real code and real file system, sampled 100 runs x 2 properties, 8-op sequences over 3 repos and their symlinks: matches the set, non-vacuous | 0.04s | yes | registry-race |

registry-race: `register` and `unregister` (cli/src/installer/registry.ts:63 and :75) read
the per-user registry with `registered()` and then rewrite all of it (`writeRegistry`, a temp
file plus rename) with no lock. They run after the transaction, outside the per-repo mutation
lock (cli/src/installer/install.ts:206, update.ts:172, uninstall.ts:338), and that lock is
per repo anyway. Two `zhrn install` runs in repos A and B can interleave: A reads [], B reads
[], A writes [A], B writes [B], and A is lost from the registry. Found by reading the code,
not reproduced (it needs two processes timed together); the cost is a repo missing from the
registry until its next install or update. Not fixed.
