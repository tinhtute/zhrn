# Triage fragment: cli/src/plan/refuse.ts (formal-gate T2)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/plan/refuse.ts` | fits: fit() clips a refusal to a 160-byte line, a byte bound a generator can push | none: formatting only, no state | none: formatting only, no state |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/plan/refuse.ts` | fast-check | real code, sampled 200 BMP-only rules up to 200 units through REFUSALS.blockMalformed: oneLineFits, non-vacuous | 0.05s | yes | split-surrogate |

split-surrogate: fit() (refuse.ts:27-33) clips the rule one UTF-16 unit at a time, so an
emoji at the cut leaves a lone high surrogate that prints as U+FFFD. A blockMalformed rule
of emoji and CJK gives a 160-byte line ending `…中\ud83d...; next: …`. The byte bound
still holds. Not fixed, escalated to the lead. `surrogateProps` in refuse.props.ts
reproduces it (exit 10, `[violation] wholeCodePoints`); it is not part of the pass check. From cli/:

    bun --bun -e "import * as m from './src/plan/refuse'; import { surrogateProps } from './tests/formal/plan-refuse/refuse.props'; import { runProps } from './tests/formal/_lib/fc'; process.exit(await runProps(surrogateProps(m), 200))"

Not run: when field and next alone exceed 160 bytes, the line still exceeds 160 (fit clips only the rule).
