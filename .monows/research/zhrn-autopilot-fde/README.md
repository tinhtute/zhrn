# zhrn as an autopilot for FDE work: record of a finished plan

> **Old record, checked against `master` on 2026-12-27. Do not run the steps again.** The code work is done and merged, in #449 to #498. That covers every step under Order in [plan.md](plan.md) up to the trial, and both audit patches.
>
> Two things are left, and the owner decides both: one real job with a deploy, and the release. `cli/package.json` says 0.50.0 (#479), but the tag `cli/v0.50.0` does not exist yet.

The files keep the text the work started from. Where one differs from `master`, `master` is right.

| File | What it holds |
|---|---|
| [plan.md](plan.md) | the plan: fourteen small PRs, their order, the PR that did each step, and the owner's answers |
| [modules.md](modules.md) | still in use: what each module keeps, its verdict, and the allowed differences; CI checks it with `scripts/ci/test-behaviour-list.sh` |
| [prs/](prs/) | per PR: requirements with acceptance commands, tasks, owners, files, risks |
| [prs/cut-list.txt](prs/cut-list.txt) | the 43 files PR 1 deletes, approved by the owner on 2026-12-23 |
| [audits/](audits/) | 72 audit records with exact old and new text, and two patches |
| [research.md](research.md) | the evidence from pstack, Matt Pocock's skills and FDE sources |

## Decided by the owner, 2026-12-22 to 2026-12-24

Later changes are marked with their date. Do not reopen these when planning. "Revised" marks a decision the owner changed later; the text here is the current one.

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
13. **New: well-known packages replace some of zhrn's own code.** Effect, `picomatch` and git's own batch mode; the list, versions and conditions are in [prs/01c-packages.md](prs/01c-packages.md). The latency limit is 25 ms, measured on the kind of binary zhrn releases. *Changed 2026-12-27: `picomatch` and the file lock on Effect were dropped, see [modules.md](modules.md), "Verdicts".*

## Limits

- The files in `prs/` come from read-only planning agents, corrected later by the lead. Each PR checks its own facts before it locks; sizes and times are estimates.
- Line numbers in `prs/` are from `8e6b5350`. #449 moved some lines in `cli/src/plan/`, so find code by name.
- 13 audit records need a measurement first. A measurement uses real tokens, so it needs the owner's yes.
