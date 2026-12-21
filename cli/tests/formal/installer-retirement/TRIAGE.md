# Triage fragment: cli/src/installer/retirement.ts (pilot, formal-gate T4)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/installer/retirement.ts` | fits: planRetirement is a decision table over disk bytes, base hash, ledger row and saved original, with a safety law | none: a single planning pass; the cases are combinations of 48 states per path, not transitions, and fast-check samples them | none: same; reads the file system at each step |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/installer/retirement.ts` | fast-check | real code and real file system, sampled 200 runs x 3 properties over two retired paths x 48 states each: removes or restores only unchanged files, settles every path, non-vacuous | 0.16s | yes | none |
