# zhrn as an autopilot for FDE work: start here

State on 2026-12-24: the owner has started the plan and chosen packages to replace some of zhrn's own code. Step 0 is done in PR #453, which waits for the owner's merge. PRs 1 and 4a come next, from `master` after that merge.

| File | What it holds |
|---|---|
| [plan.md](plan.md) | the plan: fourteen small PRs, their order, and what the owner still decides |
| [prs/](prs/) | per PR: requirements with acceptance commands, tasks, owners, files, risks |
| [prs/cut-list.txt](prs/cut-list.txt) | the 43 files PR 1 deletes, approved by the owner on 2026-12-23 |
| [audits/](audits/) | 72 audit records with exact old and new text, and two patches |
| [research.md](research.md) | the evidence from pstack, Matt Pocock's skills and FDE sources |

## Continue on another machine

1. `git fetch origin && git switch feat/full-rewrite`, then `bash scripts/install-git-hooks.sh` and `(cd cli && bun install --frozen-lockfile)`.
2. `zhrn --version` must print 0.49.0 or newer. If not, run `bash scripts/reinstall-all.sh` from a clean `master`; it installs the skills, agents, hooks and `zhrn`. Two later steps need a newer release: see Order in [plan.md](plan.md).
3. Tell the agent: "read `.monows/research/zhrn-autopilot-fde/README.md` and `plan.md`, then do the next step under Order". Before you start a step, check that no plan or PR for it exists yet.
4. `feat/full-rewrite` (PR #448) only carries these documents. Every PR in the plan starts on its own new branch from `master`, whether or not #448 is merged. Step 0 applied the patches this way, in #453; don't apply them again:

   ```bash
   A=origin/feat/full-rewrite:.monows/research/zhrn-autopilot-fde/audits   # after #448 merges: origin/master:…
   git show "$A/safe.patch" | git apply
   git show "$A/owner.patch" | git apply
   ```

   `owner.patch` applies only on top of `safe.patch`. The owner accepted all 14 of its edits. Both patches applied to `2eeffd6c`.
5. The lane is high-risk, so the lock writes only the Goal, and `to-plan` writes the phases from [prs/](prs/).

## Decided by the owner, 2026-12-22 to 2026-12-24

Do not reopen these when planning. "Revised" marks a decision the owner changed later; the text here is the current one.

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
13. **New: well-known packages replace some of zhrn's own code.** Effect, `picomatch` and git's own batch mode; the list, versions and conditions are in [prs/01c-packages.md](prs/01c-packages.md). The latency limit is 25 ms, measured on the kind of binary zhrn releases.

## Limits

- The files in `prs/` come from read-only planning agents, corrected later by the lead. Each PR checks its own facts before it locks; sizes and times are estimates.
- Line numbers in `prs/` are from `8e6b5350`. #449 moved some lines in `cli/src/plan/`, so find code by name.
- 13 audit records need a measurement first. A measurement uses real tokens, so it needs the owner's yes.
