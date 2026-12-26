# Triage fragment: cli/src/installer/check.ts (pilot, formal-gate T4)

## Triage

| file | fast-check | tla-ts |
|------|------------|--------|
| `cli/src/installer/check.ts` | none: a read-only byte and heading comparison against embedded docs; its only law, equal bytes report no drift, is one example (tests/unit/installer covers the drift cases) | none: read-only; no state or transition to explore |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
