# Triage fragment: cli/src/plan/gitread.ts (formal-gate T2)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/plan/gitread.ts` | fits: the git binary is an exact oracle for mergeBase, readAt and resolve on generated repositories | none: git is the oracle; a model would only restate its answers | none: git is the oracle; a model would only restate its answers |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/plan/gitread.ts` | fast-check | real code against git, sampled 4 seeded 20-commit DAGs x 40 pairs, loose and after repack (packs, deltas): agreesWithGit, non-vacuous (the reader's own walk and `git merge-base` each answer at least a tenth of the pairs) | 1.1s | yes | none |

Needs `git` on PATH, which the CI runner has. The check strips GIT_* from the environment
and ignores user and system git config. The broken variant (the parent of b
in place of `git merge-base`) was caught on FC_SEED 1-6 and the default seed; each pass run held
on the same seeds.
