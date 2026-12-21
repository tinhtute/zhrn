# Triage fragment: cli/src/installer/uninstall.ts (pilot, formal-gate T4)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/installer/uninstall.ts` | fits: install → uninstall is a byte-level round trip over generated repositories | fits: the per-file restore/remove/keep decision across install, edit and uninstall is a small state machine | none: uninstallProject reads git, the ledger and the disk in one pass; the decision it makes is the Quint model's, and an extracted TLA-ts copy would stub every input |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/installer/uninstall.ts` | fast-check | real code and real file system, sampled 30 runs x 5 properties (git and not): roundTrip, keepsEdits, gitignoreBytes, emptyAgents, non-vacuous | 10.7s | yes | gitignore-bytes, empty-agents (both fixed) |
| `cli/src/installer/uninstall.ts` | quint | hand model, simulated 3000 samples x 10 steps: a pre-existing file comes back or keeps the consumer's edit, created files leave | 0.8s | yes | none |

gitignore-bytes (fixed): install → uninstall did not give back a pre-existing `.gitignore` byte
for byte when it lacked a final newline or held blank-line runs: `dropLines` rewrote the file,
so `a` came back as `a\n` and `a\n\n\n\nb\n` as `a\n\nb\n`. Uninstall now restores the saved
original when the file is exactly what install made of it (`ensureLines(original)`); an edited
`.gitignore` still goes through `dropLines`.

empty-agents (fixed): a pre-existing empty or whitespace-only `AGENTS.md` (`` or `  \n`) was
deleted by uninstall: the `remainder.length === 0` branch removed the file whatever its recorded
origin. Uninstall now restores the saved original before it considers removing the file.

Checks: the `gitignoreBytes` and `emptyAgents` properties of `uninstallProps`
(roundtrip.props.ts) are in the pass check `roundtrip.fc.ts`, run by
`bash scripts/ci/test-formal-pilot.sh`; unit tests in `cli/tests/unit/installer/uninstall.test.ts`
("restores a preexisting .gitignore byte for byte…", "keeps a preexisting empty or whitespace-only AGENTS.md").
