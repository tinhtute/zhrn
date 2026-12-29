# plan guard

## Sub-features
- `zstack-cli plan guard --staged`: checks the staged plan diff (append-only block lines, lane rules, proof re-execution). The installed `pre-commit` hook `exec`s this.
- A plan without a `zhrn-plan` block is refused until `zstack-cli plan migrate`; a plan with a run contract is also held to its confirmed Goal and its acceptance commands (not driven by e2e.sh).
- `--range <base>..<head>` and `--trailer prepare|check <msgfile>`: the same checks over a commit range or a commit message (not driven by e2e.sh).

## How to get to it (user POV)
The user never calls it directly: `git commit` in an installed repository runs it through the hook. A coordinator runs `--staged` by hand to see a refusal before committing.

## Driving it with zstack-cli
```bash
git add -A && zstack-cli plan guard --staged     # after gate + close: rc 0
git commit -qm "docs(plan): close demo"     # rc 0; stderr "re-executing proof [v p1 1]: test -f README.md"
perl -pi -e 's/^(p: p1 1 output,unit\t)test -f README.md$/${1}test -f AGENTS.md/' .monows/plans/active/demo.md
git add -A && zstack-cli plan guard --staged     # rc 1
#   refused: demo p p1 1: line changed or removed; proof sets change only through amend, which appends; next: git stash push -u -- .monows/plans/active/demo.md
git commit -qm "docs(plan): rewrite proof"  # rc 1, same refusal from the hook
git reset -q && git checkout -- .
```

## Gotchas
- Without an `origin` remote, no default branch resolves, and the guard judges every lane high-risk (`R3: no default branch resolves`). Set `ZHRN_DEFAULT_BRANCH=main` in the sandbox.
- `GIT_*` variables from a parent hook would aim the guard at the caller's repository. `e2e.sh` unsets them first.
- Avoid `sed -i ''`: it is not portable. Use `perl -pi -e`.
