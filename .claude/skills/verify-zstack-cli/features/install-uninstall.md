# install / uninstall

## Sub-features
- `zstack-cli install [--root <dir>]`: writes `.monows/WORKFLOW.md`, `.monows/PROJECT.md`, `AGENTS.md`, `.gitignore` (+`.zhrn/`), `.gitattributes` (plan merge driver), five plan hooks under `.git/hooks/`, and `git config merge.zhrn-plan.driver`; prints a read-only brownfield scan first.
- `zstack-cli uninstall [--root <dir>]`: removes exactly what install wrote.

## How to get to it (user POV)
A user runs `zstack-cli install` once in a fresh repository to adopt the harness, and `zstack-cli uninstall` to leave it. This is the `AGENTS.md` § Exercise recipe.

## Driving it with zstack-cli
```bash
zstack-cli install        # rc 0; stdout has "installed  .monows/WORKFLOW.md" and "installed  .git/hooks/pre-commit (plan hook)"
test -f .monows/PROJECT.md -a -f AGENTS.md -a -x .git/hooks/pre-commit   # rc 0
zstack-cli uninstall      # rc 0; stdout ends "uninstall complete — 4 managed file(s) removed; nothing else was touched."
test -z "$(git status --porcelain)" && test ! -e .git/hooks/pre-commit    # rc 0
```
Then `zstack-cli install` again and `git add -A && git commit -qm "chore(harness): install zstack-cli"` (rc 0) to set up the plan drives.

## Gotchas
- The uninstall leaves `git status --porcelain` empty only if nothing was committed in between. After a commit, uninstall shows ` D` lines for the managed files. That is correct, not a leak.
- The installed hooks run `zstack-cli` from PATH. Without the dev build first on PATH, a sandbox commit runs the released binary.
- The installed `commit-msg` hook refuses a subject that is not `type(scope): description`. Use conventional subjects for every sandbox commit after install.
