# Triage fragment: cli/src/check/proof.ts and child.ts (formal-gate wave 2, T3)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/check/child.ts` | none: it spawns one process per call, so its inputs are processes, not values; child.test.ts compares it with the two runners it replaced | none: no state beyond one child process | none: as quint |
| `cli/src/check/proof.ts` | none: parse is unexported getopts glue already pinned by proof.test.ts; the rest runs sh through child.ts and prints | none: no state beyond one child process | none: as quint |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|

The SIGTERM-only timeout gap was the same as formal.ts's; both now run through cli/src/check/child.ts.
The repro is in check-formal/TRIAGE.md (term-only-timeout); use `check proof -t 1`.
