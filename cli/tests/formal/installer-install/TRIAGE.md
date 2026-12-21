# Triage fragment: cli/src/installer/install.ts (pilot, formal-gate T4)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/installer/install.ts` | fits: install is idempotent and composes with uninstall over generated repositories | none: install decides each file's origin once from the disk; that decision is part of the uninstall Quint model's state | none: installProject is one transaction plan with git and file-system reads at every step; an extracted copy would stub them all |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/installer/install.ts` | fast-check | real code and real file system, sampled 30 runs x 3 properties (git and not): idempotent, install twice then uninstall, non-vacuous | 1.2s | yes | none |
