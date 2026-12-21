# Triage fragment: cli/src/runtime/profile.ts (pilot, formal-gate T5)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/runtime/profile.ts` | fits: parseProfiles is a pure validator over JSON | none: a validator with no state | none: a validator over unbounded JSON input with no state machine; fast-check samples valid and defective files on the real code |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/runtime/profile.ts` | fast-check | real code, sampled 200 runs: valid files parse unchanged from object and text, each of 8 single defects and bad roots are refused, non-vacuous | 0.29s | yes | none |
