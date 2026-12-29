---
name: verify-zstack-cli
description: "Build zstack-cli from cli/ and drive it in a throwaway git repo, keeping evidence. Use to exercise a change to zstack-cli install, plan, check, git or pr before a PR, or in the check exercise step."
metadata:
  version: "0.1.0"
  internal: "true"
---

# Verify zstack-cli

Exercise `zstack-cli` end to end: build it from `cli/`, drive real commands in a throwaway repository, check what they printed and what they changed, and keep that evidence after cleanup. The base recipe is `AGENTS.md` § Exercise; this skill extends it with a doctor, a feature map, evidence rules and a script that runs one drive per area. When to exercise and how to report it belongs to `skills/stages/check/references/check-exercise.md`.

Never drive the `zstack-cli` on PATH: the released binary may lack `check`, `git` and `pr`. Never drive it in this repository.

## Launch

`zstack-cli` is a short-lived CLI: launch means build once, then start every drive in its own isolated sandbox.

1. Build from the `cli/` of the checkout under test into a temp dir, never `cli/dist` (a verify tree is read-only):
   `work=$(mktemp -d) && mkdir -p "$work/bin" "$work/src" && git ls-files -co --exclude-standard cli models.json | tar cf - -T - | tar xf - -C "$work/src" && (cd "$work/src/cli" && chmod -R u+w . && bun install --frozen-lockfile && bun build src/cli.ts --outfile "$work/bin/zstack-cli" --target bun)`
2. Put `$work/bin` first on PATH. The hooks `zstack-cli install` writes call `zstack-cli` from PATH, so a commit in the sandbox runs whichever `zstack-cli` PATH finds first.
3. Isolate: `export XDG_CONFIG_HOME=$work/xdg GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 ZHRN_DEFAULT_BRANCH=main`, and under a git hook first `unset $(git rev-parse --local-env-vars)`.
4. Make the sandbox: `git init -q -b main` under `$work/repo`, a local `user.name`/`user.email`, one commit with a `type(scope): subject` message.

It is ready when the doctor passes.

## Doctor

Ask one read-only question before driving and after any failed drive: is this the build under test?

- `zstack-cli --version` prints `zstack-cli version 0.0.0-dev` (a released build prints its release number).
- `command -v zstack-cli` prints `$work/bin/zstack-cli`.
- `zstack-cli check --help` exits 0.

If the doctor fails, report `not exercised: <why>`. That is not a product failure.

## Drive

Pick the area the change touches in [features/README.md](features/README.md). Each feature file gives the user's path, the exact commands, the expected exit codes and output lines, and the gotchas. Drive the changed path once, then one failure case. For each drive, check a side effect the tests do not show:
- a file written or removed;
- a git ref, the worktree list or `git status --porcelain`;
- the argv a fake `gh` received.

Rules:
- Drive the real user path: the `zstack-cli` binary in a real git repository. No internal setters or test-only entry points.
- Assert on stable handles: exact output lines and exit codes. Some commands exit 0 on a bad result (`check panel` with a sha mismatch, `plan baseline` with a failing command), so assert on their output, not only their exit code.
- Use a mock only at a boundary production already isolates: a fake `gh` first on PATH for `pr state`. Never open a real PR and never use the network.
- If a precondition is missing, the drive fails and the reason goes in that feature's Gotchas. Never weaken a journey to make it pass.

## Evidence

Keep these for every drive, in a directory outside the sandbox (`${VERIFY_ZHRN_EVIDENCE_BASE:-${TMPDIR:-/tmp}}/verify-zstack-cli-evidence.*`):
- the command;
- its stdout, stderr and exit code;
- a listing of the side effects: `git log --oneline`, `git status --porcelain`, `git worktree list`, the files present, the plan file.

In a `zstack-cli check worktree` run, `agents/verifier.md` points `TMPDIR` at a sibling of the tree inside `verify-ro.*`, and `--remove` deletes that whole directory. Set `VERIFY_ZHRN_EVIDENCE_BASE` to a dir outside the `verify-ro.*` directory before the run.

Never record a real secret. Build test keys from fragments at run time, as `e2e.sh` does.

For the PR body, use `check-exercise.md` § Report: one line per drive, command → observation, plus the evidence path.

## Cleanup

Remove only what the run created, by the paths it recorded:
- a `zstack-cli check worktree` tree, with `zstack-cli check worktree --remove <path>` (the tree is read-only);
- then the sandbox, the build dir and the config dir, with `trash` (or `rm -rf` on that mktemp path only).

Never kill by process name. Cleanup never removes the evidence directory. Confirm it still exists afterwards.

## Helpers

`scripts/e2e.sh` runs launch, doctor, one drive per area in [features/](features/README.md), evidence and cleanup in one pass, in about 5 s:

```bash
bash .claude/skills/verify-zstack-cli/scripts/e2e.sh
```

It prints `ok`/`FAIL` per drive and assertion, then `evidence: <dir>` as its last line, and exits non-zero if any drive or assertion failed. It is safe under a pre-commit hook (it unsets the `GIT_*` local env vars) and from a read-only verify tree (it writes only under its own mktemp directories; cleanup moves the work dir to the Trash where `trash` exists, else deletes it, and `summary.txt` says which). `<dir>/summary.txt` holds the verdicts. `<dir>/NN-<drive>.{cmd,out,err,rc}` holds each drive, and `<dir>/side-effects.txt` holds the final sandbox state.

Defer to: the check stage (`skills/stages/check/`) for when to exercise and how to report; `AGENTS.md` § Exercise for the minimal install/uninstall recipe.
