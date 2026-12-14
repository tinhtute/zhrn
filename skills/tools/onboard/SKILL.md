---
name: onboard
description: "Assess a consumer repository and set it up for the zhrn lifecycle: zhrn, skills, agents, docs, hooks, gate commands and a verify skill, then print a ✓/✗ table. Use for onboard or \"set up zhrn here\"."
argument-hint: "[--report]"
metadata:
  version: "0.1.0"
---

# Onboard a consumer repository

Read the repository, show what it has and what it lacks, confirm once, then set up only what is missing and prove it with a ✓/✗ table. Onboard is idempotent: a second run on an onboarded repository writes no file and prints no ✗ it did not print before. `--report` stops after the assessment.

States: ✓ done, ✗ missing or failed (with the error or `needs <action>`), `–` skipped by scope (with the probe result), `?` the probe itself failed (offline, unauthenticated; never a reason to install).

Guardrails for every step:
- Never commit, push, `git init`, or run `zhrn update --force`.
- Never overwrite consumer text: write a file only when it is absent, a section only when its heading is absent, a scaffold line only while it still holds its `<placeholder>`.
- Never move, delete, chain or rewrite a hook zhrn did not write.
- Never guess a command. Unknown → leave it out and list it as `needs <action>`.
- In the zhrn repository itself (its root holds `skills/tools/onboard/SKILL.md` and `cli/src/installer/`), stop: it is the source, not a consumer.

## 1. Assess (read-only)
Root: `git rev-parse --show-toplevel`. Not a git repository → note it: `zhrn install --root <dir>` writes the docs and skips hooks, and a lifecycle without git has no plan guard.

Collect, citing the file for each finding:
- **Identity:** README, manifests (`package.json`, `pyproject.toml`, `go.mod`, `Cargo.toml`, `pom.xml`, `Makefile`, …), languages, entrypoints.
- **Gates:** test, typecheck, lint, build and format commands from manifest scripts, Makefile targets and CI (`.github/workflows/`, `.gitlab-ci.yml`, …). A command counts only when the repo defines it.
- **Run:** how the app starts locally (dev scripts, `docker compose`, README quickstart), ports, env, seed data.
- **Agent docs:** `AGENTS.md` (its `ZHRN` block, `## Gate Commands`, `## Exercise`, `## Unattended Shipping`), `CLAUDE.md` and whether it holds `@AGENTS.md`, `.monows/WORKFLOW.md`, `.monows/PROJECT.md` placeholders left, `.monows/plans/`, a pre-0.41 `.zharness/`.
- **Hooks:** `git config core.hooksPath`, `.husky/`, `lefthook.yml`, `.pre-commit-config.yaml`, and each non-sample file in the hooks directory. A hook without the `# zhrn-managed plan hook` marker in a slot zhrn needs (`pre-commit`, `prepare-commit-msg`, `commit-msg`, `pre-merge-commit`, `pre-push`) makes `zhrn install` refuse.
- **Verify:** a project `verify-*` skill (`.claude/skills/verify-*/SKILL.md` or the host's project skill directory).
- **Machine:** `zhrn --version` against `gh release list -R tinhtute/zhrn -L 1`; the six workflow skills (`brainstorm`, `to-plan`, `work`, `check`, `handoff`, `recall`) plus `git` and `create-verify` in the host's skill directory (Claude Code: `~/.claude/skills/<name>/SKILL.md`); the agents `scout`, `worker`, `engineer`, `sub-lead`, `verifier`, `architect` (Claude Code: `~/.claude/agents/<name>.md`).
- **Tree:** `git status --porcelain`. A dirty tree is allowed; say onboard's files will sit beside the owner's changes.

## 2. Confirm once
Show one table: each row the finding, the action onboard proposes, and the file or machine path it writes. Then ask once with the host's question tool:
1. Scope: `Repo and machine` (Recommended) / `Repo only` / `Report only`.
2. Only when `## Unattended Shipping` is absent: `Leave absent: Land never auto-merges` (Recommended) / `Auto-merge: low-risk`. A choice of auto-merge writes the section with `High-risk paths:` set to the CI, hook and installer paths the assessment found, and `Merge method:` from the repo's history (`merge`, `squash` or `rebase`).

Unattended (no one to ask): `Repo only`, Unattended Shipping left absent. Repo only with `create-verify` not installed leaves the verify row ✗ `needs: install the skills (scope Repo and machine)`.

## 3. Apply, in this order
Skip a row that is already ✓. A failed row is ✗ with its error; continue with rows that do not depend on it.
1. **zhrn** (machine): missing or older than the latest release → `gh api -H 'Accept: application/vnd.github.raw' repos/tinhtute/zhrn/contents/scripts/install-zhrn.sh | bash`.
2. **Skills** (machine): any listed skill missing → `npx skills add git@github.com:tinhtute/zhrn.git -a <host> -g -y` (Claude Code: `claude-code`).
3. **Agents** (machine, Claude Code): any agent missing → shallow-clone `tinhtute/zhrn` into a temp dir, run its `scripts/install-agents.sh`, then `trash` the clone.
4. **Foreign hooks:** present → ✗ `needs owner: move <paths> aside`, quoting the `mv` command `zhrn install` prints. Run it only on the owner's explicit yes in this session; otherwise skip the install and update rows.
5. **Harness docs and hooks:** no `.monows/WORKFLOW.md` → `zhrn install`; otherwise `zhrn update --check`, and on drift `zhrn update`. An update refused for an edited `AGENTS.md` block → ✗ with its diff; the owner moves the edit outside the markers.
6. **CLAUDE.md:** present without `@AGENTS.md` → append that line at the end. Absent → leave it absent.
7. **PROJECT.md:** fill the What, gate-command and Architecture lines that still hold `<…>` and have a finding from step 1; a gate kind the repo has no tool for is `n/a`. Who, Non-goals and the plan line stay for `brainstorm lock`. ✓ when no fillable line with a finding is left; stay at or under 50 lines.
8. **Verify skill:** none → run the `create-verify` skill in `create` mode. No start command → ✗ `needs <action>`; a skill that never passed its proof → ✗ `draft: <what failed>`.
9. **`AGENTS.md` sections**, each only when its heading is absent, appended after the `ZHRN` end marker in this order:
   - `## Gate Commands`: a ```bash block of the gate commands found, one `# <what>` comment line above each. `zhrn plan baseline` reads this block.
   - `## Exercise`, only with a known start command: the build command if any, the start command, readiness, and the verify skill's path when row 8 left one.
   - `## Unattended Shipping`: only on the owner's auto-merge choice in step 2.

## 4. Prove
Re-run the step 1 probes, then print:

```markdown
| Item | State | Evidence |
|---|---|---|
| zhrn | ✓ | zhrn version 0.45.1 |
| skills | ✓ | 8/8 in ~/.claude/skills |
| agents | ✓ | 6/6 in ~/.claude/agents |
| harness docs | ✓ | zhrn update --check: current |
| plan hooks + merge driver | ✓ | 5 hooks marked; merge.zhrn-plan.driver set |
| CLAUDE.md import | ✓ | @AGENTS.md present (or: no CLAUDE.md) |
| PROJECT.md | ✓ | 2 placeholders left (who, non-goals) |
| Gate Commands | ✓ | 3 commands |
| Exercise | ✗ | needs owner: no start command found |
| Unattended Shipping | ✓ | absent by choice: no auto-merge |
| verify skill | ✓ | .claude/skills/verify-app, proved once |
```

Close with `git status --porcelain` (the files onboard wrote, uncommitted for review), every `needs <action>`, and the next step: `recall state` to start, `brainstorm` for the first change.

Defer to: `create-verify` (the verify skill), `recall` (session start), `brainstorm` (first change), `git` (committing what onboard wrote).
