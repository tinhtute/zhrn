# Triage fragment: cli/src/cli.ts, cli/src/routes.ts, cli/src/types.d.ts (root files) (pilot, formal-gate T5)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/cli.ts` | none: the entry point; it dispatches argv[2] to a lazily imported module and sets the exit code | none: no state | none: top-level dynamic imports and process exits |
| `cli/src/routes.ts` | none: a constant list of three route names | none: a constant, no rule | none: a constant, no rule |
| `cli/src/types.d.ts` | none: an ambient module declaration for .md imports, no runtime code | none: no runtime code | none: no runtime code |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
