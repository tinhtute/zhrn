# poteto-distilled research

- `analysis.md`: `DeaglePC/poteto-distilled` read against zhrn at `cli/v0.46.3`.
- `HANDOFF-PROMPT.md`: the handoff that started the four `distilled-*` plans.
- `upstream-cursor.md`: the upstream ledger, one row per upstream commit read, with its verdict. `skills/poteto-mode/NOTICE.md` stays the pin.

## Reading upstream

1. Before reading any upstream commit, grep the ledger for its sha: `grep -n '<first 7 chars>' .monows/research/poteto-distilled/upstream-cursor.md`. A hit means the commit was already read: stop and reuse the earlier verdict instead of reading it again.
2. Read only what lies after the pin in `NOTICE.md`. Each commit gets one ledger row (sha, date read, change, verdict `adopt` / `adapt` / `reject`, reason), added in the same commit that ports the change or records the reject, together with the `NOTICE.md` row it needs.
3. Run `python3 -I scripts/ci/upstream-ledger.py --check .monows/research/poteto-distilled/upstream-cursor.md` before committing.

## Intake proposal

`python3 -I scripts/ci/upstream-intake.py --dry-run` reads the pin and the per-file rows in `NOTICE.md` and the ledger, and prints each adapted file, the upstream commit it cites, whether that is behind the pin, and the verdict it would need. It reads no network, writes nothing, never edits `NOTICE.md`, and no CI job runs it. `--apply` is refused on purpose: a port is a planned change, applied by an agent under a plan and reviewed like any other diff.

### What the dry run verifies offline
- It verifies what the repository holds: that each adapted file's `NOTICE.md` row parses, that the cited upstream sha is behind the pin, and that the ledger has a row (and verdict) for it.
- It cannot verify what only upstream holds. With no network it cannot fetch upstream, so it cannot confirm that a cited sha exists there, and it cannot diff an upstream commit against the local file.
- A clean dry run therefore means the local records agree with each other. It does not mean the records match upstream.

### A row with no known source commit
Two ports record no upstream sha: `5505f07` ("port swarm, arena and interrogate rules from pstack") and `025c593` ("give each rule a stable ID").

- Neither has a `NOTICE.md` row yet, so the dry run does not list them; a clean dry run says nothing about them.
- A sha is never guessed or back-filled from a similar-looking commit. Before any further port that touches their files, the owner finds each source commit in the upstream repository and adds the row.

## Rolling back a port

Undo a bad port with `git revert` of the port commit alone, never by re-reading upstream. The previous pin stays in the ledger, and the revert adds its own row, so the history shows what was taken and why it went.
