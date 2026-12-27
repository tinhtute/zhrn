# zhrn as an autopilot for FDE work: start here

**State on 2026-12-27: a record of finished work. Do not run the steps under Order in [plan.md](plan.md) again.** The code part was carried out in PRs #449 to #498; the plan files are in `.monows/plans/completed/`.

What remains, both for the owner to start: one real job with a deploy ([plan.md](plan.md), "The real job"), and publishing 0.50.0.

| File | What it holds |
|---|---|
| [plan.md](plan.md) | the plan: fourteen small PRs, their order, and what the owner still decides |
| [modules.md](modules.md) | the live file here: what each module of the CLI and each script keeps, the check that proves it, its verdict, and the size ceiling of `cli/src`; CI checks it |
| [prs/](prs/) | per PR, as planned: requirements with acceptance commands, tasks, owners, files, risks |
| [prs/cut-list.txt](prs/cut-list.txt) | the 43 files the owner approved for deletion on 2026-12-23; #455 deleted 42, and the `teamwork` playbook stays |
| [audits/](audits/) | 72 audit records with exact old and new text, and two patches that #453 applied: do not apply them again |
| [research.md](research.md) | the evidence from pstack, Matt Pocock's skills and FDE sources |

## Decided by the owner, 2026-12-22 to 2026-12-24

Do not reopen these when planning. "Revised" marks a decision the owner changed later; the text here is the current one, except where a line says it was dropped later.

1. "For the FDE role" means zhrn helps a person who is an FDE. That person owns discovery and customer acceptance.
2. A job runs from requirement to production alone and stops once, before the production deploy. A change on an always-review path may merge after an independent agent approves, unless a rule, hook or other constraint there prevents it.
3. The `zhrn` CLI decides and records; the coding agent spawns agents. No agent runtime in the CLI.
4. A full rewrite is accepted, including `check`, the installer and the hooks.
5. Small pieces, one plan and one PR each. During this rewrite agents stop at an open PR; the owner merges, releases and installs.
6. **Revised: redesign from first principles, with less code and the same behaviour.** For each module, ask which behaviour it keeps. None: delete it. A new version would be shorter: write the new one. The list of behaviours is fixed before the rewrite, and new code must pass that same list. `zhrn teamwork` and Quint go. The guard refuses plans without a block until `zhrn plan migrate`.
7. **Revised: more verification, per customer repository.** Each repository gets two verify skills, one that drives the real app and one that is formal. Models are written for that repository's own rules. An unclear requirement still gets a talk, a prototype, then a small model that finds conflicting cases, each shown to the owner in plain words.
8. Claude Code first, tuned for the newest Claude models. Other agents get no special support.
9. **Revised: the proof is one real job in a real app.** It is `zbrain` unless the owner picks another app that meets the conditions in [plan.md](plan.md), "The real job". The owner picks the job before the trial.
10. Estimates use agent time, not a human calendar. When the requirement is A, offer to research a deeper A first; never build the bigger version unasked.
11. zhrn takes pstack's name wherever both mean the same thing.
12. **New: agents wait for a person less.** Every human wait that goes gets a machine check in its place. A clear request needs no goal confirmation.
13. **New: well-known packages replace some of zhrn's own code.** Effect, `picomatch` and git's own batch mode; the list, versions and conditions are in [prs/01c-packages.md](prs/01c-packages.md). The latency limit is 25 ms, measured on the kind of binary zhrn releases. **`picomatch` and the lock on Effect were dropped by the owner on 2026-12-27:** the reasons are in [modules.md](modules.md).

## Limits

- The files in `prs/` come from read-only planning agents, corrected later by the lead. Sizes and times are estimates, and names and paths are from before the renames of #490.
- Line numbers in `prs/` are from `8e6b5350`. #449 moved some lines in `cli/src/plan/`, so find code by name.
- 13 audit records need a measurement first. A measurement uses real tokens, so it needs the owner's yes.
