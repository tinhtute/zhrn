# Triage fragment: cli/src/plan/baseline.ts (formal-gate T2)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/plan/baseline.ts` | fits: appendToLog is a pure text transform with an exactly-once contract | none: pure text transform, no state machine | none: pure text transform, no state machine |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/plan/baseline.ts` | fast-check | real code, sampled 200 runs over plans with one `## Log`: exactlyOnce, non-vacuous | 0.05s | yes | two-logs (fixed) |

two-logs: FIXED. appendToLog used to write the entries into every `## Log` section while
baseFromLog read only the first. It now throws "the plan has two ## Log sections (second at
line N)" and returns nothing, so no caller writes (owner decision: refuse). Checks:
`twoLogsRefused` in baseline.props.ts (pass check `baseline.fc.ts`, run by
`bash scripts/ci/test-formal-pilot.sh`) and the unit test in tests/unit/plan/baseline.test.ts.
The verb path in verbs.ts reaches the generic handler (exit 3, "error: ..."); a typed
refusal there needs a verbs.ts change, which is outside this phase.

