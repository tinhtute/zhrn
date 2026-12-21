# Triage fragment: cli/src/installer/consumer.ts (pilot, formal-gate T4)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/installer/consumer.ts` | fits: the .gitattributes line goes in and out byte for byte through the real transaction engine, and every written hook is recognised | none: the hook and merge-driver wiring are git calls with no state of their own beyond the ledger rows uninstall already models | none: the code is git and file-system I/O end to end; an extracted copy would be all stubs |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/installer/consumer.ts` | fast-check | real code and real file system (executeTransaction), sampled 60 runs x 4 properties: round trip, keeps edits, hooks recognised, non-vacuous | 0.09s | yes | none |
