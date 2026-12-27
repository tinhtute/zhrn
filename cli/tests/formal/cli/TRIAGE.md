# Triage fragment: cli/src/cli.ts, cli/src/commands.ts, cli/src/help.ts, cli/src/types.d.ts (root files) (pilot, formal-gate T5)

## Triage

| file | fast-check | tla-ts |
|------|------------|--------|
| `cli/src/cli.ts` | none: the entry point; it dispatches argv[2] to a lazily imported module and sets the exit code | none: top-level dynamic imports and process exits |
| `cli/src/commands.ts` | none: a declaration that effect/cli parses; each handler only calls a module checked elsewhere | none: no state |
| `cli/src/help.ts` | none: constant texts | none: constant texts |
| `cli/src/types.d.ts` | none: an ambient module declaration for .md imports, no runtime code | none: no runtime code |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
