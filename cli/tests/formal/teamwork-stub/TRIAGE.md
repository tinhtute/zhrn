# Triage fragment: cli/src/teamwork/stub.ts (pilot, formal-gate T5)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/teamwork/stub.ts` | fits: oneLine and typedLine are pure string rules | none: a pure string rule, no state | none: a pure string rule over unbounded text, and MAX_TYPED_BYTES depends on process.platform |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/teamwork/stub.ts` | fast-check | real code, sampled 200 texts with every C0 control, DEL, CRLF and multibyte text: no control reaches the line, the rest is kept, the byte limit is exact, non-vacuous | 0.21s | yes | none |
