# Triage fragment: cli/src/installer/uninstall.ts (pilot, formal-gate T4)

## Triage

| file | fast-check | tla-ts |
|------|------------|--------|
| `cli/src/installer/uninstall.ts` | fits: install → uninstall is a byte-level round trip over generated repositories | none: uninstallProject reads git, the ledger and the disk in one pass; an extracted copy would stub every input |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/installer/uninstall.ts` | fast-check | real code and real file system, sampled 30 runs x 9 properties (git and not): roundtrip.fc.ts (roundTrip, keepsEdits, gitignoreBytes, emptyAgents, non-vacuous), preserved.fc.ts (preserved over up to 7 commands, non-vacuous), edits.fc.ts (originalSurvivesEdits over up to 8 commands, edits and deletions, non-vacuous) | 15.5s | yes | gitignore-bytes, empty-agents, update-uninstalled (all fixed) |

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

update-uninstalled (fixed): `zstack-cli update` overwrote a `.monows/WORKFLOW.md` that zstack-cli did not manage and
saved no copy, in a repository without an install and after an uninstall that gave the file back. Update now
records the origins and saves the originals as install does when the manifest has no row for `WORKFLOW.md`,
and refuses to overwrite the file when an original is already saved. Checks: `preserved` and `originalSurvivesEdits` start with
install or update and run update without a condition; unit tests in `cli/tests/unit/installer/update.test.ts`
("update saves a WORKFLOW.md zstack-cli does not manage…").
