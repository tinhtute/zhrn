# Triage fragment: cli/src/installer/ci-template.ts (pilot, formal-gate T4)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/installer/ci-template.ts` | none: the install and uninstall operations are covered end to end by the installer-uninstall round trip (the CI template is in its generator) | none: the TLA-ts model already explores the same install/edit/uninstall state space exhaustively | fits: ciTemplateInstallOperations and ciTemplateUninstallOperations extract unchanged against stubbed disk, ledger and base |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/installer/ci-template.ts` | tla-ts | extracted real code with stubs, exhaustive to 4 steps over install/uninstall/old install/edit, 30 states: never touches foreign bytes, removes its own unchanged template | 2.5s | yes | none |
