# Triage fragment: cli/src/teamwork/pi.ts (pilot, formal-gate T5)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/teamwork/pi.ts` | none: drives the external pi binary over processes and files; `zhrn teamwork conformance --runtime pi` is its check | none: the protocol it must keep is modelled in teamwork-mock/mock.qnt; this file is the process plumbing | none: process and file I/O, which TLA-ts cannot run |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
