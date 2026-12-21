# Triage fragment: cli/src/plan/trailer.ts (formal-gate T2)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/plan/trailer.ts` | fits: prepareMessage and checkMessage are pure string functions with an idempotence contract | none: pure string functions; phaseDone is modelled in plan-guard | none: pure string functions; phaseDone is modelled in plan-guard |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/plan/trailer.ts` | fast-check | real code, sampled 1000 runs: idempotent, satisfiesCheck, non-vacuous | 0.25s | yes | none |
