# zhrn feature map

One file per area. Each file names its sub-features, the user's path to them, the exact commands with expected exit codes and output (from a recorded `scripts/e2e.sh` run), and the gotchas. Every command assumes the sandbox from SKILL.md § Launch: `$work/bin/zhrn` first on PATH, own `XDG_CONFIG_HOME`, `ZHRN_DEFAULT_BRANCH=main`, cwd the throwaway repo.

| Area | File | e2e.sh drives |
|---|---|---|
| install / uninstall | [install-uninstall.md](install-uninstall.md) | `install`, `uninstall`, `uninstall-clean` |
| plan new → gate → close | [plan-lifecycle.md](plan-lifecycle.md) | `plan-new` … `plan-status` |
| plan guard | [plan-guard.md](plan-guard.md) | `guard-accept`, `guard-refuse`, `guard-hook-refuse` |
| plan baseline | [plan-baseline.md](plan-baseline.md) | `plan-baseline-no-gate-cmds`, `plan-baseline`, `plan-baseline-log` |
| check risk | [check-risk.md](check-risk.md) | `check-risk`, `check-risk-bad-sha` |
| check panel | [check-panel.md](check-panel.md) | `check-panel`, `check-panel-sha-mismatch` |
| check proof | [check-proof.md](check-proof.md) | `check-proof`, `check-proof-fail` |
| check worktree | [check-worktree.md](check-worktree.md) | `check-worktree` … `check-worktree-refuse` |
| git scan / group | [git-scan-group.md](git-scan-group.md) | `git-group`, `git-scan-clean`, `git-scan-hit` |
| pr state | [pr-state.md](pr-state.md) | `pr-state`, `pr-state-error`, `pr-state-gh-args` |

Not driven: `zhrn update`, `plan amend|block|unblock|migrate|base|merge`, `teamwork conformance`. Add a file here when a change touches one of them.
