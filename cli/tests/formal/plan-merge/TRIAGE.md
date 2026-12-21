# Triage fragment: cli/src/plan/merge.ts (pilot, formal-gate T1)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/plan/merge.ts` | fits: mergeBlocks is a pure block union over parsed records | fits: the union and clash rules are a small set model | fits: the "Block union (pure)" section extracts and checks unchanged |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/plan/merge.ts` | fast-check | real code, sampled 200 runs: commutative, union, canonical, idempotent, non-vacuous | 0.2s | yes | refusal-order |
| `cli/src/plan/merge.ts` | quint | hand model, simulated 2000 samples x 8 steps: commutative, keeps every key | 1.2s | yes | none |
| `cli/src/plan/merge.ts` | tla-ts | extracted real code (types as any), exhaustive over a 3-record pool, 2048 states: commutative, idempotent | 6.2s | yes | none |

refusal-order: when both sides clash on more than one key, the refusal names a
different key depending on argument order. a = [v build 1 BLOCKED, v ship 1 BLOCKED],
b = [v ship 1 UNBLOCKED, v build 1 UNBLOCKED], seq 1, base null:
merge(null, a, b) refuses on `ship v seq 1`, merge(null, b, a) on `build v seq 1`.
The verdict (refuse) and every ok result commute, as merge.ts:69 states; only the
refusal text differs. Not fixed: a fix changes refusal text (escalated to the lead).
`refusalOrderProp` in merge.props.ts reproduces it (exit 10, `[violation] refusalCommutative`);
it is not part of the pass check. From cli/:

    bun --bun -e "import * as m from './src/plan/merge'; import { refusalOrderProp } from './tests/formal/plan-merge/merge.props'; import { runProps } from './tests/formal/_lib/fc'; process.exit(await runProps(refusalOrderProp(m), 200))"
