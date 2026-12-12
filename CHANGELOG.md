# Changelog

## Unreleased

### Added
- `zhrn check risk|panel|proof|worktree`, `zhrn git scan|group`, `zhrn pr state` and `zhrn plan baseline`. They replace eight scripts: `risk-facts.sh`, `panel-merge.py`, `record-check.sh`, `readonly-worktree.sh`, `baseline.sh`, `pr-state.sh`, `scan-staged.sh` and `group-staged.sh`.
- `zhrn plan guard --range <base>..<head> --no-proofs`: every structural rule, no proof re-execution. This repository's pre-push hook uses it for a branch other than the default one; pre-commit, a default-branch push and CI still re-execute. An older zhrn falls back to the full call.

### Removed
- The eight scripts above, deleted with no shim. Stages now call the `zhrn` subcommands.

### Breaking
- The check stage and Land need the `zhrn` binary. Released zhrn 0.44.0 lacks the new subcommands (exit 2, unknown command), so `check` and Land fail closed (needs-review, never auto-merge) until a release carries `zhrn check`: the next release, tagged after this change merges.
- The `git` skill commits only after `zhrn git scan` exits 0 and groups with `zhrn git group`, so without the subcommands it stops instead of committing; teamwork and autopilot ticks stop without `zhrn pr state`.
- Skill-only consumers and unsupported platforms lose `zhrn check`. A rubric change takes effect only after a release.
