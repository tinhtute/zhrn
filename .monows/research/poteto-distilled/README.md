# poteto-distilled research

- `analysis.md`: `DeaglePC/poteto-distilled` read against zhrn at `cli/v0.46.3`.
- `HANDOFF-PROMPT.md`: the handoff that started the four `distilled-*` plans.
- `upstream-cursor.md`: the upstream ledger, one row per upstream commit read, with its verdict. `skills/poteto/NOTICE.md` stays the pin.

## Reading upstream

1. Before reading any upstream commit, grep the ledger for its sha: `grep -n '<first 7 chars>' .monows/research/poteto-distilled/upstream-cursor.md`. A hit means the commit was already read: stop and reuse the earlier verdict instead of reading it again.
2. Read only what lies after the pin in `NOTICE.md`. Each commit gets one ledger row (sha, date read, change, verdict `adopt` / `adapt` / `reject`, reason), added in the same commit that ports the change or records the reject, together with the `NOTICE.md` row it needs.
3. Run `python3 -I scripts/ci/upstream-ledger.py --check .monows/research/poteto-distilled/upstream-cursor.md` before committing.

## Intake proposal

`python3 -I scripts/ci/upstream-intake.py --dry-run` reads the pin and the per-file rows in `NOTICE.md` and the ledger, and prints each adapted file, the upstream commit it cites, whether that is behind the pin, and the verdict it would need. It reads no network, writes nothing, never edits `NOTICE.md`, and no CI job runs it. `--apply` is refused on purpose: a port is a planned change, applied by an agent under a plan and reviewed like any other diff.

## Rolling back a port

Undo a bad port with `git revert` of the port commit alone, never by re-reading upstream. The previous pin stays in the ledger, and the revert adds its own row, so the history shows what was taken and why it went.
