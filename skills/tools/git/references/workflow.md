# git skill: workflow reference
> This is the `git` skill's own procedure, not a harness-projected playbook. It
> is not part of the embedded doc set and `zhrn install` never writes it.
> Edit it here — the binary does not ship workflow procedures. A stale `git.md` under a repository's `docs/playbooks/` is a
> leftover projection from before the deprojection and can be removed after its ownership is checked.

## Purpose
Git operations with conventional commits: staging, committing, pushing, pull requests, and merges. `git` owns no harness entity — a missing, stale, or broken harness never blocks it; Git operations remain non-mutating to harness state.

Loaded by `SKILL.md` for `pr` and `merge` only; `cm`/`cp` steps, commit output, error handling, anti-patterns, and exit condition live in `SKILL.md`.
### `pr`: Create pull request
PRs are based on **remote** diffs, not local — local diff includes unpushed changes.

```bash
git fetch origin && git push -u origin HEAD || exit 1
BASE=$TO_BRANCH
if [ -z "$BASE" ]; then
  BASE=$(git symbolic-ref --quiet --short refs/remotes/origin/HEAD 2>/dev/null | sed 's|^origin/||')
  [ -z "$BASE" ] || git show-ref --verify --quiet "refs/remotes/origin/$BASE" || git show-ref --verify --quiet "refs/heads/$BASE" || BASE=""
  [ -n "$BASE" ] || for c in main master; do
    { git show-ref --verify --quiet "refs/remotes/origin/$c" || git show-ref --verify --quiet "refs/heads/$c"; } && BASE=$c && break
  done
  [ -n "$BASE" ] || BASE=$(git branch --show-current)
fi
HEAD=$(git rev-parse --abbrev-ref HEAD)
git log "origin/$BASE...origin/$HEAD" --oneline
git diff origin/$BASE...origin/$HEAD --stat
```

The push also creates a branch that is not on the remote yet. The block stops when the fetch or the push fails, because the remote branch is then stale: report git's error as-is, create no PR, do not suggest a force push, and rerun the whole block once the cause is fixed. A stacked PR (base is another feature branch) is retargeted with `gh api -X PATCH 'repos/{owner}/{repo}/pulls/<n>' -f base=<default>` (`gh pr edit` fails on gh 2.46.0) once the lower PR merges, before it merges itself; otherwise it lands on the dead branch. Title: conventional-commit format, <72 chars, no version numbers. Body: a one-minute briefing for a reviewer who has the diff, under 40 lines, short sentences; full SHAs and long logs go in a linked artifact. `## Tradeoffs` only when a reviewer would ask about a rejected alternative. Create with:

```bash
gh pr create --base $BASE --head $HEAD --title "..." --body "$(cat <<'EOF'
## Why
1-3 sentences: the problem and the approach.

## What changed
- 1-3 bullets; name a path only when it carries the change

## Scope
- What it covers and what it deliberately leaves out

## Blast Radius
1-2 sentences: who or what it touches, and why that is safe or risky.

## Verification
- Each command run and its outcome
EOF
)"
```

Do not use local-comparison commands (`git diff main...HEAD`, `git diff --cached`, `git status`) to describe PR scope.
### `merge`: Merge branches
```bash
git fetch origin && git checkout {TO_BRANCH} && git pull origin {TO_BRANCH} || exit 1
git merge origin/{FROM_BRANCH} --no-ff -m "merge: {FROM_BRANCH} into {TO_BRANCH}" || exit 1
git push origin {TO_BRANCH}
```

Merge from `origin/{FROM_BRANCH}`, never the local branch — this ensures only committed+pushed changes are merged, not local WIP. Before merging, check for conflicts: `git merge --no-commit --no-ff origin/{FROM_BRANCH}` then abort. The block stops at the first command that fails. Fetch, checkout or pull failed → report git's error and do not merge. On conflicts: resolve manually, stage only the resolved files by path (`git add path/to/file1 path/to/file2`), `git commit`, then `git push origin {TO_BRANCH}`; report to the caller if clarification is needed. Push rejected → stop and report git's error and that the merge is local only; never claim it was pushed, and do not suggest a force push.
## Output Format
**For `pr`/`merge`:** save a report to `.zhrn/cache/reports/git/{YYYYMMDD-HHmm}-{operation}.md` (gitignored local scratch — `git` is a sidecar skill and does not own harness lifecycle artifacts), with frontmatter `title`, `description`, `status: completed`, `created`, `tags: [git, {operation}]`.
## Exit Conditions
- `pr`: fetch and push succeeded, PR created from the remote diff with a conventional title and Why / What changed / Scope / Blast Radius / Verification body.
- `merge`: target branch fetched and merged from the remote source branch with `--no-ff`, conflicts resolved or reported, push accepted by the remote. Any failed fetch, checkout, pull or push → not done: stopped and reported with git's error.
