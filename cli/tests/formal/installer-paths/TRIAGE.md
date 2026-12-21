# Triage fragment: cli/src/installer/paths.ts (pilot, formal-gate T4)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/installer/paths.ts` | fits: the original-file naming must be injective and its names disjoint across the managed set | none: a single call with no state between calls; nothing for a model to step through | none: a single call with no state between calls; nothing for a model to step through |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/installer/paths.ts` | fast-check | real code, sampled 200 runs x 5 properties over 6-token paths: injective, escapes, first name is safePath, disjoint on the managed shape, non-vacuous | 0.03s | yes | legacy-name (latent) |

legacy-name (latent): `originalFileNames` also returns the pre-rename name, and
`legacySafePath` (cli/src/installer/paths.ts:26) maps `/` to `__`, the same spelling
`safePath` gives `_`. So `a/b` and `a_b` share `a__b.orig`: a saved original of one could
be read as the other's. No path that gets a saved original holds `_` today (the pass check
asserts it for the five managed files and every retired playbook path), so it cannot happen
yet; it would once such a path has an underscore. Not fixed. `legacyCollisionProps` reproduces it (exit 10,
counterexample `["/","_"]`). From cli/:

    bun --bun -e "import * as m from './src/installer/paths'; import { legacyCollisionProps } from './tests/formal/installer-paths/names.props'; import { runProps } from './tests/formal/_lib/fc'; process.exit(await runProps(legacyCollisionProps(m), 200))"
