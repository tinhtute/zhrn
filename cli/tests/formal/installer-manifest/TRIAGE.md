# Triage fragment: cli/src/installer/manifest.ts (pilot, formal-gate T4)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/installer/manifest.ts` | fits: a JSON codec with a round-trip and canonical-order law, plus refusal of any garbage | none: a single call with no state between calls; nothing for a model to step through | none: a single call with no state between calls; nothing for a model to step through |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/installer/manifest.ts` | fast-check | real code, sampled 200 runs x 4 properties: round trip, canonical bytes, refuses with ManifestError only, non-vacuous | 0.04s | yes | null-manifest |

null-manifest: a `.zhrn/base/manifest.json` that holds the JSON literal `null` escapes
`parseBaseManifest` as a TypeError, not a ManifestError: `raw[MANIFEST_VERSION_KEY]` at
cli/src/installer/manifest.ts:37 dereferences null. `zhrn update` then prints
`error: null is not an object (evaluating 'raw[MANIFEST_VERSION_KEY]')` instead of the
`parse .zhrn/base/manifest.json: expected …` message `{}` gets; both exit 1. Not fixed.
The pass property skips that literal; `nullManifestProps` reproduces it (exit 10,
counterexample `null`). From cli/:

    bun --bun -e "import * as m from './src/installer/manifest'; import { nullManifestProps } from './tests/formal/installer-manifest/manifest.props'; import { runProps } from './tests/formal/_lib/fc'; process.exit(await runProps(nullManifestProps(m), 20))"
