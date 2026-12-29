---
name: onboard
description: "Assess a consumer repo and set up what the zstack lifecycle lacks: zstack-cli, skills, agents, docs, hooks, gates, a verify skill. Use for onboard, \"set up zstack-cli here\", \"make this repo agent-ready\"."
argument-hint: "[--report]"
metadata:
  version: "0.2.0"
---

# Onboard

## Outcome Contract
- Outcome: a consumer repository is ready for the lifecycle (`recall` → `brainstorm` → `work` → `check` → `git`), and the owner can see what changed and why.
- Done when: every row in [references/rows.md](references/rows.md) is ✓, `–`, or ✗ with a concrete `needs <action>`; a second run writes nothing.
- Evidence: the final row table, `git status --porcelain`, and the hooks and git config `zstack-cli install` reported (they never show in porcelain).
- Authorization: the owner reviews every write. So onboard commits nothing and runs no `git init` or `--force`. It edits a consumer file only by appending a missing line or section, or by filling a scaffold placeholder. It moves no hook zstack-cli did not write.

## Modes
| Mode | When | Stops after |
|---|---|---|
| run (default) | "onboard", "set up zstack-cli here" | Prove |
| `--report` | "what would onboard change?" | Assess |

The zstack repository itself (its root holds `cli/src/installer/`) is the source, not a consumer: stop.

## Flow
1. **Assess:** read [references/rows.md](references/rows.md). Collect its findings, then evaluate each row's ✓ check. Read only; cite the file behind each finding.
2. **Confirm once:** show each row with its state and the fix you propose. Ask two things:
   - the scope: repo and machine, repo only, or report only;
   - auto-merge, but only when `## Unattended Shipping` is absent. Leaving it absent means Land never auto-merges.

   With no one to ask, use repo only and leave Unattended Shipping absent.
3. **Apply:** fix the ✗ rows in table order. A fix whose Needs row is ✗ is not run (`?` and `–` do not block): the row stays ✗ and names it (repo only on a machine without `create-verification-skill` → verify skill ✗ `needs: skills`). Keep going past failures.
4. **Prove:** evaluate every ✓ check again. Print `| Item | State | Evidence |`, then `git status --porcelain`, every `needs`, and the next step (`recall state`, then `brainstorm`).

States: ✓ the check passes, whatever the scope; ✗ missing or failed, with the error or `needs <action>`; `–` failing but skipped by scope; `?` the probe itself failed (offline, unauthenticated), which never triggers an install.

Defer to: `create-verification-skill` (the verify skill), `recall` (session start), `brainstorm` (first change), `git` (committing what onboard wrote).
