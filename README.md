# zstack

Turn a git repository into a legible, agent-ready workspace.

`zstack-cli` installs a small repository protocol, keeps it updated, and records plan
transitions (`zstack-cli plan`). The stages also call `zstack-cli check`, `zstack-cli git`,
`zstack-cli pr` and `zstack-cli runtime`. The repository stays the system of record: zstack-cli is
not a task database, tracker, orchestrator or runtime. This repo also ships the
SDLC skills and harness agents that read the protocol.

Start with [`AGENTS.md`](AGENTS.md), then [`.monows/WORKFLOW.md`](.monows/WORKFLOW.md).

## Give this to a coding agent

Paste into the consumer repository's chat:

```text
Read https://raw.githubusercontent.com/tinhtute/zstack/master/llm.txt and follow its setup instructions.
```

## Install zstack-cli

Once per machine (`gh` + `tar`; Linux amd64/arm64, macOS arm64; `zstack-cli plan` needs
git 2.36 or newer), then in the target repo:

```bash
bash scripts/install-zstack-cli.sh && zstack-cli --version
zstack-cli install            # idempotent; --root <dir> if cwd is elsewhere
```

`install` writes the `ZHRN` block in `AGENTS.md`, `.monows/WORKFLOW.md`,
a `.monows/PROJECT.md` scaffold, `.zhrn/base/` (update tracking), lines in
`.gitignore` and `.gitattributes`, five git hooks that call `zstack-cli plan guard`, a
merge driver for plans in the local git config, and the pull request job
`.github/workflows/zhrn-plan-guard.yml`. It never writes `CLAUDE.md`, skills,
credentials or background processes, and it stops before writing anything when
the repo has its own hook in one of those five places.

## Maintain an installation

```bash
zstack-cli update             # refresh WORKFLOW.md, the AGENTS.md block and zstack-cli's hooks
zstack-cli update --force     # overwrite an edited AGENTS.md block
zstack-cli update --check [--all]   # report drift only; --all = every registered repo
zstack-cli uninstall          # remove managed files only
```

`update` keeps `PROJECT.md` and the recovery data of edited files. If the
`AGENTS.md` block was edited, it prints the diff and exits non-zero until you
move the edit outside the markers or pass `--force`. A pre-0.41 `.zharness/`
moves to `.zhrn/` on the first update.

### Upgrade from zhrn

Install `zstack-cli` on each machine and CI runner, then run `zstack-cli update`
in each managed repository to refresh the hooks, merge command and unedited CI
workflow. Update custom workflows that still invoke `zhrn` by hand. Keep the old
binary until scripts and saved plan proofs that call `zhrn` have finished.
The registry, `.zhrn/` state, `ZHRN_*` settings and `zhrn-plan` blocks stay compatible.

### Upgrade from 0.49.0

1. Update `zstack-cli` on every machine and in CI first (git 2.36 or newer): 0.49.0
   refuses the plans the new skills write.
2. Then update the skills and agents, and run `zstack-cli update` in each repo. A repo
   without zstack-cli's git hooks needs `zstack-cli install` once.
3. The router stays `/poteto`, but other skills, playbooks and one agent have
   new names. The old names are gone, but the word "autopilot" still works.
   Coming from 0.50.0 to 0.50.2? Those releases gave the router another name:
   see 0.51.0 in [`CHANGELOG.md`](CHANGELOG.md) for the skill to remove.
   `npx skills add` leaves the old skills in place: remove them yourself, or run
   `bash scripts/reinstall-all.sh` from a clone on `master` with `trash` installed.

The 0.50.0 section of [`CHANGELOG.md`](CHANGELOG.md) lists every other
rename. Its **Breaking** entries also cover plans without a `zhrn-plan` block,
version 1 proof policies and extended path globs, which need a change.

## Install the skills and agents

Required: **brainstorm, to-plan, work, check, handoff, recall**. `grill` also
needs `in-your-own-words` and `reframe`. Installing over SSH needs local keys.

```bash
npx skills add git@github.com:tinhtute/zstack.git --list   # list only
npx skills add git@github.com:tinhtute/zstack.git -a claude-code pi -g -y
bash scripts/install-agents.sh    # scout, worker, engineer, verifier, challenger
```

In a consumer repo, the `onboard` skill sets up the rest. Claude Code setup
(global `CLAUDE.md`, rules, settings, statusline) lives in
[monoclaudian](https://github.com/tinhtute/monoclaudian). On the owner's
machine, `bash scripts/reinstall-all.sh` pulls `master`, reinstalls everything
and prints a ✓/✗ table (`--verify`: table only).

## Usage

Start a task with `/poteto <task>`. The router picks one playbook in
`skills/poteto` and runs the skills its steps name.

New in 0.50.0, each also usable on its own:

- `why`: explains why code is the way it is, citing commits, PRs and issues.
- `architect`: sketches two designs before any code and picks one.
- `deslop`: cleans the lines a change added; four playbooks run it before `check`.
- `interrogate`: tries to break a change and reports only what a run proves.

![poteto routes a task to one of seventeen playbooks, each a chain of skills](site/assets/workflow.png)

![zstack-cli installs the doc set and moves plan state; skills are installed separately and read it](site/assets/architecture.png)

`/poteto teamwork: <program>` or `/poteto slp: <program>` runs a multi-day
program with a Lead, Peers and an optional Supervisor
([playbook](skills/poteto/playbooks/teamwork.md)).

![teamwork (SLP): the Lead assigns work to Peers, evidence of a wrong premise goes back up and can change the plan, an optional Supervisor beside the Lead only asks](site/assets/teamwork-slp.png)

Diagram sources: [`workflow.tldraw`](site/assets/workflow.tldraw),
[`architecture.tldraw`](site/assets/architecture.tldraw),
[`teamwork-slp.svg`](site/assets/teamwork-slp.svg).

## Versions

Current release: v0.51.0. Since v0.15 there is no SQLite or task database; pin
`v0.14.x` for the old binary. CLI contract: [`cli/docs/CONTRACT.md`](cli/docs/CONTRACT.md).

## Development

Gate commands are in [`AGENTS.md`](AGENTS.md).

## License

MIT
