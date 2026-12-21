# Triage fragment: cli/src/git/index.ts (pilot, formal-gate T5)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/git/index.ts` | none: argv dispatch to a lazily imported module; no rule of its own to check | none: a two-way dispatcher, no state | none: a two-way dispatcher, no state |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
