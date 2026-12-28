# Upstream ledger

One row per upstream commit this repository has read, with the verdict it got. `skills/poteto-mode/NOTICE.md` is the pin and the per-file attribution; this file is the history behind it. It is a document, not state: nothing writes it but a reviewed commit, and a row is added in the same commit that ports, adapts or rejects the change.

- Before reading upstream, grep this file for the sha (`grep -n '<first 7 chars>' .monows/research/poteto-distilled/upstream-cursor.md`). A hit is a duplicate: stop and reuse the earlier verdict.
- Verdicts: `adopt` (copy), `adapt` (take the idea, our text), `reject` (not taken). A commit with mixed verdicts is `adapt`, and its Reason names the rejected part.
- Date read is the date this repository first recorded reading the commit, not the upstream commit date.
- Rollback: a bad port is undone with `git revert` of the port commit alone, never by re-reading upstream. Both the port's row and the revert's row stay here, and the previous pin's row stays too, so the next reader sees what was taken and why it went.
- Check: `python3 -I scripts/ci/upstream-ledger.py --check .monows/research/poteto-distilled/upstream-cursor.md` refuses a duplicate sha, a row with no verdict, a malformed date, a sha that `NOTICE.md` does not cite and a header with no `|---|` line, and checks every table row, rows after a blank line included. `python3 -I scripts/ci/upstream-ledger.py --selftest` proves each fixture fails for its reason and that `upstream-intake.py --dry-run` changes nothing while `--apply` is refused.

## Rows

| Upstream | Sha | Date read | Change | Verdict | Reason |
|---|---|---|---|---|---|
| michael-denyer/pstack-claude | `903e7385382389806c59d6989b6274e24165082b` | 2026-10-22 | poteto-mode playbooks: ship landing steps, refactoring, perf, babysit, prototype (release 0.9.101) | adapt | mapped to Claude Code tools in our text (`7b48396`); the lead re-read the license and copyright lines at this commit on 2026-12-18 |
| cursor/plugins `pstack/` | `6b03002` | 2026-11-09 | v0.15.36: hillclimb, pause, orchestrate and autopilot playbooks, the `how` skill | adapt | our text and our names (NOTICE names-that-differ table); the pin before 0.15.51 |
| cursor/plugins `pstack/` | `24621db` | 2026-11-13 | `create-verification-skill`: readiness, doctor, dry-run and cleanup rules | adapt | folded into `check-exercise.md` (`8bc9449`), not a skill of its own |
| cursor/plugins `pstack/` | `ce649c0` | 2026-11-16 | v0.15.42: `automate-me` session mining, confidence grades and draft rules | adapt | folded into retro; the count thresholds and the artifact table are ours |
| cursor/plugins `pstack/` | `e58dd04` | 2026-11-19 | v0.15.44 tree: `recall` skill; Gemini 4 Neon panel seat | adapt | recall adapted with our `state` mode and `lead (unverified)` rule; the Gemini seat is rejected: no cross-vendor panel seat |
| cursor/plugins `pstack/` | `dbf4981` | 2026-12-01 | v0.15.23: `in-your-own-words` skill | adopt | body copied unchanged; only the frontmatter is ours |
| cursor/plugins `pstack/` | `9e278fe` | 2026-12-01 | v0.15.48: `reframe` skill | adopt | body copied unchanged; only the frontmatter is ours |
| cursor/plugins `pstack/` | `2f87c85` | 2026-12-07 | adds `worker.md` operator rules, deletes the orchestrate playbook, Opus-first routing capped at xhigh; last change to the recall text; shorter `architect` skill | adapt | operator rules and the orchestrate rules adapted (teamwork playbook), `architect` adapted as `skills/reason/architect` (2026-12-28); Opus-first routing is rejected: `models.json` stays the model policy |
| cursor/plugins `pstack/` | `bf0c7cd` | 2026-12-07 | new default models; edits the `comment-sicko` agent; one-file `why` skill | adapt | `skills/reason/why` takes the rule of `why` (2026-12-28); the default models are rejected: `models.json` stays the model policy, and we ship no `comment-sicko` (its keep-list is in `skills/tools/deslop`, 2026-12-28) |
| cursor/plugins `pstack/` | `dd24b67` | 2026-12-07 | Gemini panel seat at `neon-xhigh` | reject | no cross-vendor panel seat |
| cursor/plugins `pstack/` | `aa9d1df` | 2026-12-07 | v0.15.51 (the pin): `create-verification-skill`; `/no-prose` and eval playbook controls | adapt | `.claude/skills/verify-zhrn` adapts the skill; `/no-prose` and the eval controls are rejected: no eval playbook, no cross-vendor judge |
| cursor/plugins `pstack/` | `c49b37a` | 2026-12-14 | `create-verification-skill` as a generator | adapt | `skills/tools/create-verify` create mode; the owner reversed the no-generator half of `aa9d1df` |
| cursor/plugins `pstack/` | `6714489` | 2026-12-14 | `maintain-verification-skill` | adapt | `skills/tools/create-verify` maintain mode; proven corrections stay uncommitted instead of a PR |
| cursor/plugins `pstack/` | `ab1f702` | 2026-12-28 | v0.15.35: last change to the `interrogate` skill | adapt | `skills/stages/interrogate`; its panel line per model is replaced by our opt-in panel |
| cursor/plugins `cursor-team-kit/` | `b21ab16` | 2026-12-28 | v1.0.0: `deslop` skill | adapt | `skills/tools/deslop`: its list of code slop and its behavior rule; the scope check and the proof are ours |
