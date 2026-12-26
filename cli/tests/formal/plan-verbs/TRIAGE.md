# Triage fragment: cli/src/plan/verbs.ts (pilot, formal-gate T1)

## Triage

| file | fast-check | tla-ts |
|------|------------|--------|
| `cli/src/plan/verbs.ts` | fits: runVerbWith takes injectable deps, so verb sequences run on a temp plan | fits: the block-state helpers and nextLine extract as pure functions |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/plan/verbs.ts` | fast-check | real code, sampled 100 scenarios of 1-14 verbs: refusals keep bytes, one record per accept, close, abandon and gate guards, next line is accepted and lists every phase that can run now; 4 mutants caught; run-flow/flow.fc.ts, 1000 runs until live: may-deploy, the live answer and close exit 0 only when the approvals and checks kept beside the plan allow it, and are not refused when they do; 11 mutants caught | 2.6s | yes | none |
| `cli/src/plan/verbs.ts` | tla-ts | extracted real code, proofSetHash without sha256, exhaustive to 2 appended records, 1086 states: nextLine suggests only acceptable close, gate and unblock, and none once the plan ended | 4.0s | yes | none |
