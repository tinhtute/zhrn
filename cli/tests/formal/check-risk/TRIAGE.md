# Triage fragment: cli/src/check/risk.ts (formal-gate wave 2, T3)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/check/risk.ts` | fits: a version-only package.json change is exempt iff it bumps to a strictly later semver | none: the facts are a pure function of one git diff, no state machine | none: as quint |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/check/risk.ts` | fast-check | real code, sampled 40 runs (one temp git repo each): exempt iff SemVer 2.0.0 precedence goes up, build metadata ignored | 1.2s | yes | glob-exit-3 (fixed) |

glob-exit-3: FIXED. runRisk catches the GlobError the matcher throws and exits 2 (the
documented usage/config exit; RISK_HELP now lists it). Checks: `refusedGlobExits2` in
risk.props.ts (pass check `risk.fc.ts`) and the unit test in tests/unit/check/risk.test.ts.
`.monows/proof-policy.json` is now a built-in always-review path, never exempt.

