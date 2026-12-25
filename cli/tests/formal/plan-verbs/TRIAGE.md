# Triage fragment: cli/src/plan/verbs.ts (pilot, formal-gate T1)

## Triage

| file | fast-check | tla-ts |
|------|------------|--------|
| `cli/src/plan/verbs.ts` | fits: runVerbWith takes injectable deps, so verb sequences run on a temp plan | fits: the block-state helpers and nextLine extract as pure functions |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/plan/verbs.ts` | fast-check | real code, sampled 100 scenarios of 1-14 verbs: refusals keep bytes, one record per accept, close, abandon and gate guards, next line is accepted and lists every phase that can run now; 4 mutants caught | 0.4s | yes | none |
| `cli/src/plan/verbs.ts` | tla-ts | extracted real code, proofSetHash without sha256, exhaustive to 2 appended records, 1086 states: nextLine suggests only acceptable close, gate and unblock, and none once the plan ended | 4.0s | yes | none |
