# Triage fragment: cli/src/plan/trailer.ts (formal-gate T2)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/plan/trailer.ts` | fits: prepareMessage and checkMessage are pure string functions with an idempotence contract; trailerPhase names a commit from two blocks | none: pure string functions; phaseDone is modelled in plan-guard | none: pure string functions; phaseDone is modelled in plan-guard |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/plan/trailer.ts` | fast-check | real code, sampled 1000 runs: idempotent, satisfiesCheck, non-vacuous; names.fc.ts, 300 runs: an answer names its ask, no phases name goal, planning names the first phase; 3 mutants caught | 0.4s | yes | none |
