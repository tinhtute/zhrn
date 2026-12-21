# Triage fragment: cli/src/plan/merge.ts (pilot, formal-gate T1)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/plan/merge.ts` | fits: mergeBlocks is a pure block union over parsed records | fits: the union and clash rules are a small set model | fits: the "Block union (pure)" section extracts and checks unchanged |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/plan/merge.ts` | fast-check | real code, sampled 200 runs: commutative, union, canonical, idempotent, non-vacuous | 0.2s | yes | refusal-order (fixed) |
| `cli/src/plan/merge.ts` | quint | hand model, simulated 2000 samples x 8 steps: commutative, keeps every key | 1.2s | yes | none |
| `cli/src/plan/merge.ts` | tla-ts | extracted real code (types as any), exhaustive over a 3-record pool, 2048 states: commutative, idempotent | 6.2s | yes | none |

refusal-order: FIXED. mergeBlocks now collects every clashing key and names the
lexicographically first, so the refusal is the same for either argument order. Checks:
`refusalCommutative` in merge.props.ts (pass check `merge.fc.ts`) and the unit test in
tests/unit/plan/merge.test.ts.

