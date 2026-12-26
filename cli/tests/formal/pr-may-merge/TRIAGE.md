# Triage fragment: cli/src/pr/may-merge.ts (autonomous-run)

## Triage

| file | fast-check | tla-ts |
|------|------------|--------|
| `cli/src/pr/may-merge.ts` | fits: planShortfall is a pure function of the plan at the head and of what git says two commits differ in, so it can be checked against the rule in words | none: one decision, no state |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/pr/may-merge.ts` | fast-check | real code, sampled 200 runs (2000 per mutant): nothing is missing exactly when an independent full verdict stands on the head with an app verify and a formal check, on a run that goes to a merge, or for a fix PR when that verdict stands on a run until merged, non-vacuous; the CI count and the gh read are outside it | 0.18s | yes | none |
