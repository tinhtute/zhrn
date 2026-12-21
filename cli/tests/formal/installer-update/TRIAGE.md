# Triage fragment: cli/src/installer/update.ts (pilot, formal-gate T4)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/installer/update.ts` | fits: update after install is a no-op, and a hand-edited AGENTS.md block is refused with nothing written | none: update is one pass that composes install, migration and retirement, each checked in its own module | none: updateProject is one transaction plan over git and the file system; an extracted copy would stub every input |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/installer/update.ts` | fast-check | real code and real file system, sampled 30 runs x 3 properties (git and not): no-op after install, refuses an edited block, non-vacuous | 0.8s | yes | none |
