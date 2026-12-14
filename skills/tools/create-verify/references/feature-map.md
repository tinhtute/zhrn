# Feature Map Shape
The `features/` directory of a generated `verify-<app>` skill. The example app is Notes, a web app with a CLI; replace every name, command and handle with what the target repository actually has.
## features/README.md
```markdown
# Notes verification map

The maintained source for verifying Notes. Read this index before driving, then follow the matching feature file.

## Baseline preconditions
- Launch Notes at `http://127.0.0.1:4173` with `NOTES_DATA_DIR=$TMP/notes-verify-$RUN_ID`, so runs never share state.
- Seed notes titled `Quarterly plan` and `Grocery list`.
- Evidence goes to `EVIDENCE=${XDG_STATE_HOME:-$HOME/.local/state}/verify-notes/$RUN_ID`, outside the work tree; cleanup never removes it.
- The doctor reports the expected URL, data directory and build revision.
- Never drive an instance this run did not start.

## Driving conventions
- Start every recipe from the baseline unless its preconditions say otherwise.
- ARIA roles and accessible names over CSS selectors or DOM position.
- Commands are literal; keep quoted names and flags unchanged.
- Restore seeded data after a mutation; never remove proof artifacts.

## Proof and skip reporting
- Capture the action and the resulting state, not only the final screen.
- UI proof: an ARIA snapshot and a screenshot showing the app identity. CLI proof: the command, stdout, stderr and exit code.
- Mutation proof: a read-only second view of the stored value.
- Record the feature ID and the entry point with every artifact.
- Unreachable path: the command tried and the unmet precondition. Never report a skipped entry point as verified through another one.

## Features
- [Create a note](create-note.md): browser and CLI creation, cancel, persistence.
- [Search notes](search.md): toolbar, keyboard and CLI search; match, empty and clear states.
```
## One feature file
An H1, one paragraph on the user-visible behavior, then exactly these four H2s in this order; `<harness>` in the third names the real one (Playwright CLI here, curl for an HTTP API, tmux for a TUI). Keep implementation details out: only user paths, stable handles, required state, commands and observable proof.

```markdown
# Create a note

A user saves a titled note from the browser or the CLI, cancels an unfinished draft, and sees the saved note from a second view.

## Sub-features
- `create-save` persists a title and body.
- `create-cancel` discards an unfinished draft.
- `create-cli` creates the same note from the terminal.

## How to get to it (user POV)
- The `New note` button in the toolbar.
- Press `n` with focus outside an editable field.
- `notes create --title <title> --body <body>`.

## Driving it with Playwright CLI
Preconditions: Notes healthy at the baseline URL; no note titled `Release checklist`.

- **Save.** Choose `New note`, fill `Title` with `Release checklist` and `Body` with `Tag and publish`, choose `Save note`. A status `Note saved` appears.
- **Persistence.** Open `All notes`, then `Release checklist`. The editor shows both saved values.
- **Cancel.** Open `New note`, fill `Title` with `Discard me`, choose `Cancel`. The list has no `Discard me` link.
- **CLI.** `notes create --title "CLI note" --body "From terminal" --format json` exits 0; stdout has the new ID and title.
- **Proof.** ARIA snapshot and screenshot of `All notes` to `$EVIDENCE/create-note/`; both show `Release checklist` and `CLI note`.

## Gotchas
- `n` typed inside a textbox inserts the character instead of opening an editor.
- Titles are trimmed on save: assert the rendered title, not the draft input.
- A save status alone is not proof; reopen the note from the list.
```
