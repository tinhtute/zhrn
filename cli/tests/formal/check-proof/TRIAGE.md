# Triage fragment: cli/src/check/proof.ts (formal-gate wave 2, T3)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/check/proof.ts` | none: parse is unexported getopts glue already pinned by proof.test.ts; the rest spawns sh per command, so its inputs are processes, not values | none: no state beyond one child process | none: as quint |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|

The SIGTERM-only timeout gap (cli/src/check/proof.ts:364-366) is the same as formal.ts's.
The repro is in check-formal/TRIAGE.md (term-only-timeout); use `check proof -t 1`.
