# Triage fragment: cli/src/plan/model.ts (core-plan-model T1)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/plan/model.ts` | fits: readBody is a pure scan, so each entry can be checked against the line it cites | none: a reader, no state; phaseDone is modelled in plan-guard | none: a reader, no state; phaseDone is modelled in plan-guard |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/plan/model.ts` | fast-check | real code, sampled 200 bodies of 8 to 24 lines: entriesMatchLines (every entry of every exact section, at its line), non-vacuous | 0.1s | yes | none |
