# Triage fragment: cli/src/check/panel.ts (formal-gate wave 2, T3)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/check/panel.ts` | fits: printRaw then parseRaw must give back every JSON value | none: pure functions, no state or concurrency | none: as quint |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/check/panel.ts` | fast-check | real code, sampled 1000 runs: round-trip of null, bool, integers of any size, floats (integral, -0.0, NaN, infinities), binary strings with lone surrogates, lists, objects with their key order | 0.3s | yes | none |

Not checked, on purpose: reviewer-order invariance of mergePanel. `merge` depends on
order by design: a tie keeps the lowest reviewer index. The whole command is compared with
the hand-written version it replaced by cli/tests/unit/check/panel-base.ts.
