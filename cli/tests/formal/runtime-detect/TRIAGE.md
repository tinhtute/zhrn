# Triage fragment: cli/src/runtime/detect.ts (pilot, formal-gate T5)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/runtime/detect.ts` | fits: detect is pure over an env map and the profile list | none: TLA-ts checks the extracted real rule exhaustively; a hand model would restate it | fits: matches, pick and detect extract cleanly; the env domain is small and finite |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/runtime/detect.ts` | fast-check | real code over the real runtimes.json, sampled 200 environments: first match wins per axis, an override wins or is refused, matched is exact, non-vacuous | 0.12s | yes | none |
| `cli/src/runtime/detect.ts` | tla-ts | extracted real code with stubs (DetectError declared, a 3-profile list in place of runtimes.json), exhaustive over 5 env markers, 432 states: first match wins, override wins or is refused, matched is exact | 1.25s | yes | none |
