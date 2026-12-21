# Triage fragment: cli/src/plan/migrate.ts (formal-gate T2)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/plan/migrate.ts` | fits: planMigration is a pure one-shot transform whose output the block parser and baseFromLog can check | none: one-shot text transform, no state | none: one-shot text transform, no state |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/plan/migrate.ts` | fast-check | real code, sampled 200 old-shape plans (1-3 phases, 0-3 baselines on one SHA): migrates (parses, keeps body, p set per phase, base = baseFromLog), non-vacuous | 0.11s | yes | none |

Multi-SHA logs are left out on purpose: there migrate takes the last baseline line
(migrate.ts:17-18 and 255-262, a documented decision with its own unit test), while
baseFromLog takes the first SHA. Untested divergence for the lead: migrate.ts:104 accepts
a `## Log` heading with trailing whitespace, but baseFromLog and the guard need it exact.
