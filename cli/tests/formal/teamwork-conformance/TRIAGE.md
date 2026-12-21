# Triage fragment: cli/src/teamwork/conformance.ts (pilot, formal-gate T5)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/teamwork/conformance.ts` | fits: runTeamworkConformance takes any TeamworkRuntime, so faults can be injected around the real mock | none: a fixed linear script, not a nondeterministic protocol; the lifecycle it exercises is modelled in teamwork-mock/mock.qnt | none: async (an await on every runtime call) with timers; TLA-ts actions are synchronous |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/teamwork/conformance.ts` | fast-check | real code against the real mock runtime with 9 injected faults (setTimeout at 0 ms), sampled 100 fault sets of 0-2 faults: a faithful runtime passes with the full evidence trail, any fault fails, non-vacuous | 0.60s | yes | none |
