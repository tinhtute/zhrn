# Triage fragment: cli/src/runtime/cli.ts (pilot, formal-gate T5)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/runtime/cli.ts` | none: argv parsing and printing over detect(), which runtime-detect checks | none: no state | none: no state; writes to process.stdout |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
