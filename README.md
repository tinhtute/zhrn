# zstack

Give a coding agent a task with `/poteto`. It picks a playbook and runs the
skills for that task. For work that spans sessions, `zstack-cli` records the
plan, decisions and verification results in Markdown alongside your code.

[Latest release](https://github.com/tinhtute/zstack/releases/latest) · [Upgrade from zhrn](#upgrade-from-zhrn) · [CLI reference](cli/docs/CONTRACT.md)

## Quick start

To have an agent set up your project, open the target repository and paste this prompt.

```text
Read https://raw.githubusercontent.com/tinhtute/zstack/master/llm.txt and follow its setup instructions.
```

### Install manually

You need Git 2.36 or newer, authenticated GitHub CLI (`gh`), `tar` and `npx`.
Release binaries support macOS arm64 and Linux amd64 and arm64.

Run these commands once per machine. This example installs skills for Claude Code and pi.

```bash
git clone https://github.com/tinhtute/zstack.git
cd zstack
bash scripts/install-zstack-cli.sh
zstack-cli --version
npx skills add https://github.com/tinhtute/zstack -a claude-code pi -g -y
bash scripts/install-agents.sh  # Claude Code agents
```

Keep `~/.local/bin` on your PATH. Switch to **the repository you want to work on**
and run `zstack-cli install`. Then run `/onboard` in your agent to configure project checks.

## Start a task

```text
/poteto Find out why the import fails on an empty CSV and add a regression test.
```

The [router](skills/poteto/SKILL.md) selects a playbook from your request.
Here are three examples.

![Poteto routes research to findings, a bug fix to tested code and shipping to a release.](site/assets/workflow.png)

[Edit the workflow diagram](site/assets/workflow.tldraw) · [Browse the workflow stages](skills/stages/README.md)

## What changes in your repository

The CLI adds a managed block to `AGENTS.md`, writes `.monows/WORKFLOW.md` and
creates `.monows/PROJECT.md` for project-specific guidance. It tracks installed
files under `.zhrn/base/` and updates `.gitignore` and `.gitattributes`.

![Skills read AGENTS.md and call zstack-cli. Git hooks and pull request checks validate plan changes.](site/assets/architecture.png)

[Edit the architecture diagram](site/assets/architecture.tldraw)

Five Git hooks and a merge driver protect plans in `.monows/plans/`.
Installation stops before writing if a hook slot contains a custom hook.
The installer adds `.github/workflows/zhrn-plan-guard.yml` if absent.
Review the workflow and add any setup steps your verification commands need.

| Task | Command |
| --- | --- |
| Check for drift without writing | `zstack-cli update --check` |
| Check every registered repository | `zstack-cli update --check --all` |
| Refresh managed files | `zstack-cli update` |
| See the next step in a plan | `zstack-cli plan next` |
| Remove the managed installation | `zstack-cli uninstall` |

If you edited the managed block, `update` shows a diff and stops. Move your
edits outside the markers or use `zstack-cli update --force` to discard them.

### Upgrade from zhrn

1. Install `zstack-cli` on each machine and CI runner. Refresh your skills and agents.
2. Run `zstack-cli update` in each managed repository. It refreshes managed hooks,
   the old merge command and unedited CI workflows.
3. Update custom scripts and workflows by hand. Keep `zhrn` available while
   saved proofs still invoke it.

Existing `.zhrn/` data, `ZHRN_*` settings and `zhrn-plan` blocks remain valid.

### Upgrade from 0.49.0

Upgrade the CLI everywhere **before** installing newer skills. Version 0.49.0
rejects plans with a run contract. Run `zstack-cli install` once if the repository
has no managed hooks. See the [0.50.0 and 0.51.0 migration notes](CHANGELOG.md)
for renamed skills, old plan formats and proof policies.

## Multi-day work

Use `/poteto teamwork: <goal>` or `/poteto slp: <goal>` for work across multiple
pull requests. The Lead assigns each Peer a bounded task and reviews the
evidence. An optional Supervisor can question the approach. The Lead decides
whether to revise the plan.

![The owner sets goals, the Lead briefs Peers and Peers return evidence to the Lead.](site/assets/teamwork-slp.png)

[Edit the teamwork diagram](site/assets/teamwork-slp.tldraw) · [Teamwork playbook](skills/poteto/playbooks/teamwork.md)

## Development

See [AGENTS.md](AGENTS.md) for checks and [diagram sources](site/diagrams/) for headless exports.
On the maintainer’s machine, `bash scripts/reinstall-all.sh` pulls master and
reinstalls skills, agents, hooks and the CLI. Use `--verify` to check them without installing.
Global Claude Code settings live in [monoclaudian](https://github.com/tinhtute/monoclaudian).

## License

MIT
