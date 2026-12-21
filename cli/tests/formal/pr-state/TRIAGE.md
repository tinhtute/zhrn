# Triage fragment: cli/src/pr/state.ts (pilot, formal-gate T5)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/pr/state.ts` | fits: rollup, jqCompare, stateRow and formatRow are pure over one gh payload | none: a stateless fold over one payload, not a state machine; there are no transitions to simulate | none: stateless, and jqCompare needs Buffer.compare, which TLA-ts does not load; fast-check covers the fold on the real code |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/pr/state.ts` | fast-check | real code, sampled 200 runs: latest run wins per check (ties to the later entry), jqCompare is a total order, 7-cell rows, one-line ERROR rows, non-vacuous | 0.17s | yes | none |
