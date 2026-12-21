# Triage fragment: cli/src/plan/refuse.ts (formal-gate T2)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/plan/refuse.ts` | fits: fit() clips a refusal to a 160-byte line, a byte bound a generator can push | none: formatting only, no state | none: formatting only, no state |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/plan/refuse.ts` | fast-check | real code, sampled 200 BMP-only rules up to 200 units through REFUSALS.blockMalformed: oneLineFits, non-vacuous | 0.05s | yes | split-surrogate (fixed) |

split-surrogate: FIXED. fit() now clips on a code point boundary, so no lone surrogate
reaches the line. Checks: `wholeCodePoints` in refuse.props.ts (pass check `refuse.fc.ts`) and
the unit test in tests/unit/plan/refusals.test.ts.

Not run: when field and next alone exceed 160 bytes, the line still exceeds 160 (fit clips only the rule).

