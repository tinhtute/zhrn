# Triage fragment: cli/src/git/scan.ts (pilot, formal-gate T5)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/git/scan.ts` | none: every exported function spawns git or xargs on a real index; the one pure rule (RISKY_FILE) is not exported | none: no state machine; a scan is one grep over the index | none: the code is process calls (spawnSync of git and xargs), which TLA-ts cannot run |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
