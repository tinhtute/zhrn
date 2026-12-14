# Changelog

## Unreleased

### Added
- `onboard` skill: assesses a consumer repository, confirms once, then sets up zhrn, the skills, the agents, the harness docs and plan hooks, `## Gate Commands`, `## Exercise` and a verify skill, ending in a ✓/✗ table. It never commits, overwrites consumer text or touches a foreign hook.
- `create-verify` skill: generates or maintains a project-local `verify-<app>` skill (Launch, Doctor, Drive, Evidence, Cleanup, a `features/` map), adapted from pstack. The check stage's exercise step now takes a project verify skill as its first recipe.
- `zhrn check risk|panel|proof|worktree`, `zhrn git scan|group`, `zhrn pr state` and `zhrn plan baseline`. They replace eight scripts: `risk-facts.sh`, `panel-merge.py`, `record-check.sh`, `readonly-worktree.sh`, `baseline.sh`, `pr-state.sh`, `scan-staged.sh` and `group-staged.sh`.
- `zhrn plan guard --range <base>..<head> --no-proofs`: every structural rule, no proof re-execution. This repository's pre-push hook uses it for a branch other than the default one; pre-commit, a default-branch push and CI still re-execute. An older zhrn falls back to the full call.

### Removed
- The eight scripts above, deleted with no shim. Stages now call the `zhrn` subcommands.

### Breaking
- The check stage and Land need the `zhrn` binary. Released zhrn 0.44.0 lacks the new subcommands (exit 2, unknown command), so `check` and Land fail closed (needs-review, never auto-merge) until a release carries `zhrn check`: the next release, tagged after this change merges.
- The `git` skill commits only after `zhrn git scan` exits 0 and groups with `zhrn git group`, so without the subcommands it stops instead of committing; teamwork and autopilot ticks stop without `zhrn pr state`.
- Skill-only consumers and unsupported platforms lose `zhrn check`. A rubric change takes effect only after a release.
