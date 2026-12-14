# zhrn

Turn a git repository into a legible, agent-ready workspace.

`zhrn` installs a small repository protocol, keeps it updated, and records plan
transitions (`zhrn plan`). The stages also call `zhrn check`, `zhrn git`,
`zhrn pr` and `zhrn runtime`. The repository stays the system of record: zhrn is
not a task database, tracker, orchestrator or runtime. This repo also ships the
SDLC skills and harness agents that read the protocol.

Start with [`AGENTS.md`](AGENTS.md), then [`.monows/WORKFLOW.md`](.monows/WORKFLOW.md).

## Give this to a coding agent

Paste into the consumer repository's chat:

```text
Goal: set up or refresh the zhrn harness in this git repo.
Read: https://github.com/tinhtute/zhrn/blob/master/README.md, then this repo's AGENTS.md and .monows/WORKFLOW.md once they exist.
Steps:
1. Install the skills brainstorm, to-plan, work, check, handoff and recall (see README). If one is missing, report it and stop.
2. Install or upgrade zhrn with scripts/install-zhrn.sh if it is missing or outdated.
3. No .monows/WORKFLOW.md → zhrn install. Already installed, legacy .zharness/, or drift → zhrn update.
4. Shortcut: the onboard skill does steps 2–3 plus agents, hooks, gates and a verify skill, and prints a ✓/✗ table.
Rules:
- Never hand-write AGENTS.md; zhrn install creates it. If a CLAUDE.md already exists, add the line @AGENTS.md.
- Plans: small changes need none; multi-session work gets one .monows/plans/active/{slug}.md, moved to completed/ after verified handoff.
- check and Land need the zhrn binary and stop without it.
```

## Install zhrn

Once per machine (`gh` + `tar`; Linux amd64/arm64, macOS arm64), then in the target repo:

```bash
bash scripts/install-zhrn.sh && zhrn --version
zhrn install            # idempotent; --root <dir> if cwd is elsewhere
```

`install` writes the `ZHRN` block in `AGENTS.md`, `.monows/WORKFLOW.md`,
a `.monows/PROJECT.md` scaffold, and `.zhrn/base/` (update tracking). It never
writes `CLAUDE.md`, skills, hooks, credentials or background processes.

## Maintain an installation

```bash
zhrn update             # refresh WORKFLOW.md and the AGENTS.md block
zhrn update --force     # overwrite an edited AGENTS.md block
zhrn update --check [--all]   # report drift only; --all = every registered repo
zhrn uninstall          # remove managed files only
```

`update` keeps `PROJECT.md` and the recovery data of edited files. If the
`AGENTS.md` block was edited, it prints the diff and exits non-zero until you
move the edit outside the markers or pass `--force`. A pre-0.41 `.zharness/`
moves to `.zhrn/` on the first update.

## Install the skills and agents

Required: **brainstorm, to-plan, work, check, handoff, recall**. `grill` also
needs `in-your-own-words` and `reframe`. Installing over SSH needs local keys.

```bash
npx skills add git@github.com:tinhtute/zhrn.git --list   # list only
npx skills add git@github.com:tinhtute/zhrn.git -a claude-code pi -g -y
bash scripts/install-agents.sh    # scout, worker, engineer, sub-lead, verifier, architect
```

In a consumer repo, the `onboard` skill sets up the rest. Claude Code setup
(global `CLAUDE.md`, rules, settings, statusline) lives in
[monoclaudian](https://github.com/tinhtute/monoclaudian). On the owner's
machine, `bash scripts/reinstall-all.sh` pulls `master`, reinstalls everything
and prints a ✓/✗ table (`--verify`: table only).

## Usage

Start a task with `/poteto <task>`. The router picks one playbook in
`skills/poteto` and runs the skills its steps name.

![poteto routes a task to one of seventeen playbooks, each a chain of skills](site/assets/workflow.png)

![zhrn installs the doc set and moves plan state; skills are installed separately and read it](site/assets/architecture.png)

Diagram sources (tldraw): [`workflow.tldraw`](site/assets/workflow.tldraw),
[`architecture.tldraw`](site/assets/architecture.tldraw).

## Versions

Current release: v0.46.1. Since v0.15 there is no SQLite or task database; pin
`v0.14.x` for the old binary. CLI contract: [`cli/docs/CONTRACT.md`](cli/docs/CONTRACT.md).

## Development

Gate commands are in [`AGENTS.md`](AGENTS.md).

## License

MIT
