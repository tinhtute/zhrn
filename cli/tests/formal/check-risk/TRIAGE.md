# Triage fragment: cli/src/check/risk.ts (formal-gate wave 2, T3)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/check/risk.ts` | fits: a version-only package.json change is exempt iff it bumps to a strictly later semver | none: the facts are a pure function of one git diff, no state machine | none: as quint |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/check/risk.ts` | fast-check | real code, sampled 40 runs (one temp git repo each): exempt iff SemVer 2.0.0 precedence goes up, build metadata ignored | 1.2s | yes | glob-exit-3 |

glob-exit-3: `zhrn check risk` exits 3, not the documented 2, when an AGENTS.md path
list holds a glob the matcher refuses. cli/src/check/risk.ts:275 calls globMatches, and
the GlobError it throws is not a RiskError, so runRisk rethrows it (risk.ts:367) and
cli.ts:45-47 exits 3. RISK_HELP lists only 0 and 2. It fails closed (no facts are
printed), so this is an exit-code mismatch, not a bypass. From cli/, in a throwaway repo:

    bun build src/cli.ts --outfile /tmp/zhrn-dev --target bun >/dev/null
    T=$(mktemp -d) && cd "$T" && git init -q && printf -- '- Always-review paths: [[=a=]]\n' > AGENTS.md && git add . && git -c user.email=a@b -c user.name=a commit -qm a && echo x > f && git add f && git -c user.email=a@b -c user.name=a commit -qm b
    /tmp/zhrn-dev check risk HEAD~1 HEAD; echo rc=$?   # error: glob "[[=a=]]": ... rc=3
