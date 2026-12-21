# Triage fragment: cli/src/plan/baseline.ts (formal-gate T2)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/plan/baseline.ts` | fits: appendToLog is a pure text transform with an exactly-once contract | none: pure text transform, no state machine | none: pure text transform, no state machine |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/plan/baseline.ts` | fast-check | real code, sampled 200 runs over plans with one `## Log`: exactlyOnce, non-vacuous | 0.05s | yes | two-logs |

two-logs: with more than one `## Log` section, appendToLog (baseline.ts:97-118) writes the
entries into every one, while baseFromLog (baseline.ts:9-28) reads only the first.
`appendToLog('## Log\n- a\n## Other\n## Log\n- b\n', '- E\n')` returns
`## Log\n- a\n- E\n\n## Other\n## Log\n- b\n- E\n`. This may be parity with the retired awk;
not fixed, escalated to the lead. `twoLogsProps` in baseline.props.ts reproduces it
(exit 10, `[violation] firstLogOnly`); it is not part of the pass check. From cli/:

    bun --bun -e "import * as m from './src/plan/baseline'; import { twoLogsProps } from './tests/formal/plan-baseline/baseline.props'; import { runProps } from './tests/formal/_lib/fc'; process.exit(await runProps(twoLogsProps(m), 200))"
