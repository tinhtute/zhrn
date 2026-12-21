# Triage fragment: cli/src/installer/ownership.ts (pilot, formal-gate T4)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/installer/ownership.ts` | fits: the ledger is a keyed map with a first-wins record and a foreign-line-preserving codec, checked against a Map model | none: an in-memory map edited by one caller, with no protocol between actors; the fast-check model covers its op sequences (sampled, 8 ops over 15 keys) | none: the class keeps its state in private fields; TLA-ts would re-model the Map the fast-check model already gives |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/installer/ownership.ts` | fast-check | real code, sampled 200 runs x 4 properties, 8-op sequences over 15 keys and foreign lines: matches the model, serialize → parse, untouched bytes, non-vacuous | 0.04s | yes | none |
