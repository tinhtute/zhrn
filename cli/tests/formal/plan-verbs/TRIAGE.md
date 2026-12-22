# Triage fragment: cli/src/plan/verbs.ts (pilot, formal-gate T1)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/plan/verbs.ts` | fits: runVerbWith takes injectable deps, so verb sequences run on a temp plan | fits: the verb guards are a small state machine | fits: the block-state helpers and nextLine extract as pure functions |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/plan/verbs.ts` | fast-check | real code, sampled 100 scenarios of 1-14 verbs: refusals keep bytes, one record per accept, close, abandon and gate guards, next line is accepted | 0.1s | yes | none |
| `cli/src/plan/verbs.ts` | quint | hand model (normal lane), simulated 2000 samples x 12 steps: a closed plan stays closable, and no verb runs after close or abandon | 0.9s | yes | none |
| `cli/src/plan/verbs.ts` | tla-ts | extracted real code, proofSetHash without sha256, exhaustive to 2 appended records, 1086 states: nextLine suggests only acceptable close, gate and unblock, and none once the plan ended | 4.0s | yes | none |
