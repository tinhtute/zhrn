# Triage fragment: cli/src/installer/uninstall.ts (pilot, formal-gate T4)

## Triage

| file | fast-check | tla-ts |
|------|------------|--------|
| `cli/src/installer/uninstall.ts` | fits: install → uninstall is a byte-level round trip over generated repositories | none: uninstallProject reads git, the ledger and the disk in one pass; an extracted copy would stub every input |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/installer/uninstall.ts` | fast-check | real code and real file system, sampled 30 runs x 9 properties (git and not): roundtrip.fc.ts (roundTrip, keepsEdits, gitignoreBytes, emptyAgents, non-vacuous), preserved.fc.ts (preserved over up to 7 commands, non-vacuous), edits.fc.ts (originalSurvivesEdits over up to 8 commands, edits and deletions, non-vacuous) | 15.5s | yes | gitignore-bytes, empty-agents (both fixed), update-uninstalled (open) |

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

update-uninstalled (open, reported by plan `formal-domains`, not fixed there): `zhrn update` overwrites a
`.monows/WORKFLOW.md` that zhrn does not manage and saves no copy, so the consumer's text is lost.
The cause is in `cli/src/installer/update.ts`: it writes the file whenever its bytes differ from the
embedded ones, with no look at the manifest and no saved original, which only `install` makes. In a new
git repository:

    mkdir .monows && echo mine > .monows/WORKFLOW.md
    zhrn update                                         # exit 0, "refreshed      .monows/WORKFLOW.md"
    grep -rx mine . --exclude-dir=.git                  # nothing

`zhrn uninstall` then keeps zhrn's text ("provenance unknown"). The same loss follows an uninstall that
gave `WORKFLOW.md` back, also when it kept an edited `PROJECT.md` and with it the manifest. Until it is
fixed, `run` in preserved.props.ts skips `update` while the manifest has no row for `WORKFLOW.md`; without
that condition both `preserved` and `originalSurvivesEdits` fail (smallest case: install, uninstall, update,
uninstall).
