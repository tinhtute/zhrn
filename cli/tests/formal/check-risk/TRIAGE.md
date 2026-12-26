# Triage fragment: cli/src/check/risk.ts (formal-gate wave 2, T3)

## Triage

| file | fast-check | tla-ts |
|------|------------|--------|
| `cli/src/check/risk.ts` | fits: the three rows that send a change to a person follow from its edits and the base's policy, and a version-only package.json change is exempt iff it bumps to a strictly later semver | none: the facts are a pure function of one git diff, no state machine |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/check/risk.ts` | fast-check | real code, sampled 80 and 40 runs (one temp git repo each): every fact of a generated change against the help text, also when the change rewrites its own AGENTS.md or .gitattributes; exempt iff SemVer 2.0.0 precedence goes up, build metadata ignored, and no other line changes | 45s | yes | glob-exit-3 (fixed) |

glob-exit-3: FIXED. runRisk catches the GlobError the matcher throws and exits 2 (the
documented usage/config exit; RISK_HELP now lists it). Checks: `refusedGlobExits2` in
risk.props.ts (pass check `risk.fc.ts`) and the unit test in tests/unit/check/risk.test.ts.
`.monows/proof-policy.json` is now a built-in always-review path, never exempt.

