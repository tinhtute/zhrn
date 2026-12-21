# Triage fragment: cli/src/cli-installer.ts (pilot, formal-gate T4)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/cli-installer.ts` | none: it parses process.argv and calls process.exit when imported, so no check can load it; its logic is argument dispatch to the installer modules checked elsewhere | none: argument dispatch, no state | none: same; nothing to extract but a switch on argv |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
