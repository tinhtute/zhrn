# Triage fragment: cli/src/teamwork/mock.ts (pilot, formal-gate T5)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/teamwork/mock.ts` | fits: an in-memory runtime, so random operation sequences run against a reference model | fits: the TeamworkRuntime lifecycle (missing, idle, stopped; turns) is a small state machine | none: a class with async methods; the extractor takes top-level declarations only and TLA-ts actions are synchronous |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/teamwork/mock.ts` | fast-check | real code, sampled 200 sequences of 2-14 operations on 2 sessions: spawn once, send refused while stopped, pickup only from stopped, inspect matches the model after every step, non-vacuous | 0.44s | yes | none |
| `cli/src/teamwork/mock.ts` | quint | hand model, simulated 2000 samples x 10 steps, 2 sessions: a stopped agent gains no turn, a live one holds its spawn prompt, a missing one none | 0.72s | yes | none |
