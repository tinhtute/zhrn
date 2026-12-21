# Fixture: a report that holds

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/cli.ts` | none: argv dispatch, no state | none: no protocol | none: no state machine |
| `cli/src/plan/merge.ts` | fits: pure block union | fits: union rules | fits: mergeBlocks extracts cleanly |
| `cli/src/runtime/runtimes.json` | none: data | none: data | none: data |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/plan/merge.ts` | fast-check | real code, sampled 200 runs | 0.1s | yes | none |
| `cli/src/plan/merge.ts` | quint | hand model, simulated | 1.2s | yes | none |
| `cli/src/plan/merge.ts` | tla-ts | extracted real code, exhaustive | 1.0s | local-only | refusal order |
