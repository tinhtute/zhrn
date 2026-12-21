# Triage fragment: cli/src/installer/manifest.ts (pilot, formal-gate T4)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/installer/manifest.ts` | fits: a JSON codec with a round-trip and canonical-order law, plus refusal of any garbage | none: a single call with no state between calls; nothing for a model to step through | none: a single call with no state between calls; nothing for a model to step through |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/installer/manifest.ts` | fast-check | real code, sampled 200 runs x 5 properties: round trip, canonical bytes, refuses with ManifestError only, refuses null, non-vacuous | 0.04s | yes | null-manifest (fixed) |

null-manifest (fixed): a `.zhrn/base/manifest.json` that held the JSON literal `null` escaped
`parseBaseManifest` as a TypeError, not a ManifestError, so `zhrn update` printed
`error: null is not an object …`. `parseBaseManifest` now refuses any non-object root (null, an
array, a scalar) with the `parse .zhrn/base/manifest.json: expected …` message `{}` gets.
Checks: `refusesNull` and the unfiltered `refusesCleanly` in `manifestProps` are in the pass check
`manifest.fc.ts` (run by `bash scripts/ci/test-formal-pilot.sh`); unit test "refuses a null or
non-object manifest root with ManifestError, as for {}" in `cli/tests/unit/installer/install.test.ts`.
