# Triage fragment: cli/src/installer/uninstall.ts (pilot, formal-gate T4)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/installer/uninstall.ts` | fits: install → uninstall is a byte-level round trip over generated repositories | fits: the per-file restore/remove/keep decision across install, edit and uninstall is a small state machine | none: uninstallProject reads git, the ledger and the disk in one pass; the decision it makes is the Quint model's, and an extracted TLA-ts copy would stub every input |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/installer/uninstall.ts` | fast-check | real code and real file system, sampled 30 runs x 3 properties (git and not): roundTrip, keepsEdits, non-vacuous | 1.6s | yes | gitignore-bytes, empty-agents |
| `cli/src/installer/uninstall.ts` | quint | hand model, simulated 3000 samples x 10 steps: a pre-existing file comes back or keeps the consumer's edit, created files leave | 0.8s | yes | none |

gitignore-bytes: install → uninstall does not give back a pre-existing `.gitignore` byte
for byte when it lacks a final newline or holds blank-line runs: `dropLines`
(cli/src/installer/uninstall.ts:105, called at :285) rewrites the file, so `a` comes back
as `a\n` and `a\n\n\n\nb\n` as `a\n\nb\n`. `.gitattributes` restores its saved original
instead. With git and without.

empty-agents: a pre-existing empty or whitespace-only `AGENTS.md` (`` or `  \n`) is deleted
by uninstall: the `remainder.length === 0` branch at cli/src/installer/uninstall.ts:247
removes the file whatever its recorded origin.

Neither is fixed here. The pass generator keeps `.gitignore` tidy and `AGENTS.md`
non-blank (installer-uninstall/repo.ts); `knownBugProps` in roundtrip.props.ts reproduces
both: the command below exits 10 at `gitignoreBytes` (counterexample `a`); run it with
`{ emptyAgents: knownBugProps(m).emptyAgents }` in place of `knownBugProps(m)` for the
second (counterexample ``). From cli/:

    bun --bun -e "import * as m from './src/installer/uninstall'; import { knownBugProps } from './tests/formal/installer-uninstall/roundtrip.props'; import { runProps } from './tests/formal/_lib/fc'; process.exit(await runProps(knownBugProps(m), 20))"
