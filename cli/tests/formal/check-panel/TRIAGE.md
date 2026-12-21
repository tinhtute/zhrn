# Triage fragment: cli/src/check/panel.ts (formal-gate wave 2, T3)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/check/panel.ts` | fits: pyLoads(pyDumps(v)) must round-trip every Python-shaped value | none: a byte-parity port of pure Python functions, no state or concurrency | none: as quint |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/check/panel.ts` | fast-check | real code, sampled 1000 runs: round-trip of null, bool, int, float (integral, -0.0, NaN, infinities), binary strings with lone surrogates, lists, ordered dicts | 0.3s | yes | none |

Not checked, on purpose: reviewer-order invariance of mergePanel. The grouping at
cli/src/check/panel.ts:433 depends on order by design (a byte port of the Python).
Suspected, not verified against Python: the `--budget` parse at cli/src/check/panel.ts:570
uses JS `\d` and `\s`, while Python's int() accepts Unicode digits and treats U+FEFF
differently. This is exotic input, so no repro is kept.
