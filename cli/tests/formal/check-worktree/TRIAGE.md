# Triage fragment: cli/src/check/worktree.ts (formal-gate wave 2, T3)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/check/worktree.ts` | none: create and remove are git and chmod side effects; the one pure part is a path-shape regex pinned by worktree.test.ts | none: git owns the worktree list, the code owns no state | none: as quint |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
