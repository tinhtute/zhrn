# Triage fragment: cli/src/installer/paths.ts (pilot, formal-gate T4)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/installer/paths.ts` | fits: the original-file naming must be injective and its names disjoint across the managed set | none: a single call with no state between calls; nothing for a model to step through | none: a single call with no state between calls; nothing for a model to step through |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/installer/paths.ts` | fast-check | real code, sampled 200 runs x 7 properties over 6-token paths: injective, escapes, first name is safePath, disjoint on the managed shape, disjoint or refused on any path, the managed set passes the guard, non-vacuous | 0.04s | yes | legacy-name (latent; refused since pilot-fixes) |

legacy-name (latent; refused): `originalFileNames` also returns the pre-rename name, and
`legacySafePath` maps `/` to `__`, the same spelling `safePath` gives `_`. So `a/b` and `a_b`
share `a__b.orig`, and `a/b` and `a_2Fb` share `a_2Fb.orig`: a saved original of one could be
read as the other's. No managed path holds `_` today. The owner chose to keep the mapping and
the saved names and refuse the collision: `assertDistinctOriginalNames` (paths.ts) throws when
two paths share a saved name, and `zhrn install` and `zhrn update` run it over
`managedOriginalPaths()` (install.ts) before anything is read or written.
Checks: `disjointOrRefused` (any two paths get disjoint names exactly when the guard accepts the
pair; the strict `disjointAny` restated, since the mapping stays) and `managedPasses` in
`namesProps` are in the pass check `names.fc.ts` (run by `bash scripts/ci/test-formal-pilot.sh`);
unit tests in `cli/tests/unit/installer/paths.test.ts` build the colliding pairs.
