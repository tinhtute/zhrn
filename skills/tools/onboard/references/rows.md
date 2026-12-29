# Onboard Rows
## Findings
Collect these before evaluating rows. A command counts only when the repo defines it. If you cannot find one, record `needs <action>`; do not guess.

| Finding | From | Feeds |
|---|---|---|
| identity: what it is, languages, entrypoints | README, manifests (`package.json`, `pyproject.toml`, `go.mod`, `Cargo.toml`, `Makefile`, …) | PROJECT.md |
| gates: test, types, lint, build, format | manifest scripts, Makefile targets, CI (`.github/workflows/`, `.gitlab-ci.yml`) | PROJECT.md, Gate Commands |
| run: start command, readiness, ports, env | dev scripts, compose files, README quickstart, the server source | Exercise, verify skill |
| git | `git rev-parse --show-toplevel` | without git, `zstack-cli install --root <dir>` writes docs but no hooks, so plans run without the guard |
| hooks | `core.hooksPath`, `.husky/`, `lefthook.yml`, `.pre-commit-config.yaml`, the hooks dir | predicts a `zstack-cli install` refusal |
| tree | `git status --porcelain` | tell the owner that onboard's files will sit next to their uncommitted changes |

## Rows
Rows run in this order. "Needs" lists what must pass before the fix can run; the ✓ check itself never depends on another row.

| Row | Scope | ✓ when | Fix | Needs |
|---|---|---|---|---|
| zstack-cli | machine | `zstack-cli --version` ≥ the latest from `gh release list -R tinhtute/zstack -L 1` | `gh api -H 'Accept: application/vnd.github.raw' repos/tinhtute/zstack/contents/scripts/install-zstack-cli.sh \| bash` | – |
| skills | machine | `brainstorm`, `to-plan`, `work`, `check`, `handoff`, `recall`, `git`, `create-verification-skill` and `create-formal-verification-skill` are in the host's skill directory | `npx skills add git@github.com:tinhtute/zstack.git -a <host> -g -y` | – |
| agents | machine | `scout`, `worker`, `engineer`, `verifier` and `challenger` are in the host's agent directory (Claude Code only) | shallow-clone `tinhtute/zstack` into a temp dir, run its `scripts/install-agents.sh`, then remove the clone | – |
| harness | repo | `zstack-cli update --check` reports current | no `.monows/WORKFLOW.md`: run `zstack-cli install`; otherwise run `zstack-cli update`. A refusal (foreign hook, edited `AGENTS.md` block) is ✗, with zstack-cli's own message as evidence. Act on its suggested fix only after the owner says yes | zstack-cli |
| CLAUDE.md import | repo | there is no `CLAUDE.md`, or it contains `@AGENTS.md` | append `@AGENTS.md` | harness |
| PROJECT.md | repo | no `<…>` remains in the What, gate-command or Architecture lines that a finding can answer | fill those lines; a gate kind with no tool gets `n/a`. Leave Who, Non-goals and the plan line for `brainstorm lock` | harness |
| verify skill | repo | a `verify-*` project skill with a Launch section exists; a formal verify skill does not count | run `create-verification-skill` | skills, run finding |
| formal verify skill | repo | the owner named no area for formal checks, or `.monows/proof-policy.json` has a domain for it | run `create-formal-verification-skill` for that area | zstack-cli, skills |
| Gate Commands | repo | `AGENTS.md` has the heading | append `## Gate Commands` after the `ZHRN` block: a ```bash block, each command under a `# <what>` comment line; `zstack-cli plan baseline` reads it | harness, gates finding |
| Exercise | repo | `AGENTS.md` has the heading, naming the verify skill's path when that row is ✓ | append `## Exercise` (the start command and its readiness signal), or append the missing path line | run finding |
| Unattended Shipping | repo | the heading is present, or absent by the owner's choice or the unattended default | append `## Unattended Shipping` with `Auto-merge: low-risk`, `High-risk paths:` (the CI, hook and installer paths found) and `Merge method:` (as the history shows) | owner chose auto-merge |
