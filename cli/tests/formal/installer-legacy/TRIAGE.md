# Triage fragment: cli/src/installer/legacy.ts (pilot, formal-gate T4)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/installer/legacy.ts` | fits: migrateAgentsText and migrateGitignore are pure rewrites with exact-bytes and idempotence laws | none: the sequences assertMigratable refuses (an old binary after migration, a half-applied rollback, a held lock) end in a refusal before any write; each is a file-system predicate over one snapshot, covered by tests/unit/installer/legacy.test.ts, and a model would restate the predicate | none: same; and relocateOperations is a list map over real directory reads an extracted copy would stub |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/installer/legacy.ts` | fast-check | real code, sampled 200 runs x 4 properties over marker-like fragments: markers swapped byte for byte, idempotent, gitignore re-keyed with other lines kept, non-vacuous | 0.04s | yes | none |
