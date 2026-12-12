# install / uninstall

## Sub-features
- `zhrn install [--root <dir>]`: writes `.monows/WORKFLOW.md`, `.monows/PROJECT.md`, `AGENTS.md`, `.gitignore` (+`.zhrn/`), `.gitattributes` (plan merge driver), five plan hooks under `.git/hooks/`, and `git config merge.zhrn-plan.driver`; prints a read-only brownfield scan first.
- `zhrn uninstall [--root <dir>]`: removes exactly what install wrote.

## How to get to it (user POV)
A user runs `zhrn install` once in a fresh repository to adopt the harness, and `zhrn uninstall` to leave it. This is the `AGENTS.md` § Exercise recipe.

## Driving it with zhrn
```bash
zhrn install        # rc 0; stdout has "installed  .monows/WORKFLOW.md" and "installed  .git/hooks/pre-commit (plan hook)"
test -f .monows/PROJECT.md -a -f AGENTS.md -a -x .git/hooks/pre-commit   # rc 0
zhrn uninstall      # rc 0; stdout ends "uninstall complete — 4 managed file(s) removed; nothing else was touched."
test -z "$(git status --porcelain)" && test ! -e .git/hooks/pre-commit    # rc 0
```
Then `zhrn install` again and `git add -A && git commit -qm "chore(harness): install zhrn"` (rc 0) to set up the plan drives.

## Gotchas
- The uninstall leaves `git status --porcelain` empty only if nothing was committed in between. After a commit, uninstall shows ` D` lines for the managed files. That is correct, not a leak.
- The installed hooks run `zhrn` from PATH. Without the dev build first on PATH, a sandbox commit runs the released binary.
- The installed `commit-msg` hook refuses a subject that is not `type(scope): description`. Use conventional subjects for every sandbox commit after install.
