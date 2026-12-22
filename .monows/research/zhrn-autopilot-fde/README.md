# zhrn as an autopilot for FDE work: start here

State on 2026-12-22: the three audits and the plan are finished. No zhrn code, skill or rule has changed. Base: `8e6b5350` (0.49.0).

| File | What it holds |
|---|---|
| [plan.md](plan.md) | the plan: eleven small PRs, their order, and what the owner still decides |
| [prs/](prs/) | per PR: requirements with acceptance commands, tasks, owners, files, risks |
| [prs/cut-list.txt](prs/cut-list.txt) | the 43 files PR 1 deletes, waiting for the owner's yes |
| [audits/](audits/) | 72 audit records with exact old and new text, and two patches |
| [research.md](research.md) | the evidence from pstack, Matt Pocock's skills and FDE sources |

## Continue on another machine

1. `git fetch origin && git switch feat/full-rewrite`, then `bash scripts/install-git-hooks.sh` and `(cd cli && bun install --frozen-lockfile)`.
2. `zhrn --version` must print 0.49.0 or newer. If not, run `bash scripts/reinstall-all.sh` from a clean `master`; it installs the skills, agents, hooks and `zhrn`.
3. Tell the agent: "read `.monows/research/zhrn-autopilot-fde/README.md` and `plan.md`, ask me the questions under Ní decides, then lock `audit-edits`".
4. `feat/full-rewrite` (PR #448) only carries these documents. Every PR in the plan starts on its own new branch from `master`, whether or not #448 is merged. Step 0 applies the patches there:

   ```bash
   A=origin/feat/full-rewrite:.monows/research/zhrn-autopilot-fde/audits   # after #448 merges: origin/master:…
   git show "$A/safe.patch" | git apply
   git show "$A/owner.patch" | git apply   # first take out the edits the owner refused
   ```

   `owner.patch` applies only on top of `safe.patch`.
5. The lane is high-risk, so the lock writes only the Goal, and `to-plan` writes the phases from [prs/](prs/).

## Decided by the owner, 2026-12-22

Do not reopen these when planning.

1. "For the FDE role" means zhrn helps a person who is an FDE. That person owns discovery and customer acceptance.
2. A job runs from requirement to production alone and stops once, before the production deploy. A change on an always-review path may merge after an independent agent approves, unless a rule, hook or other constraint there prevents it.
3. The `zhrn` CLI decides and records; the coding agent spawns agents. No agent runtime in the CLI.
4. A full rewrite is accepted, including `check`, the installer and the hooks.
5. Small pieces, one plan and one PR each. During this rewrite agents stop at an open PR; the owner merges, releases and installs.
6. The new core comes together with cutting what past sessions show is unused, and only that. `zhrn teamwork` goes. The guard refuses plans without a block until `zhrn plan migrate`.
7. An unclear requirement: talk, reframe, build a prototype, then a formal model (TLA+, Lean or similar) that finds conflicting cases, each shown to the owner in plain words.
8. Claude Code first, tuned for the newest Claude models. Other agents get no special support.
9. The proof is one real customer job, picked by the owner.
10. Estimates use agent time, not a human calendar. When the requirement is A, offer to research a deeper A first; never build the bigger version unasked.
11. zhrn takes pstack's name wherever both mean the same thing.

## Limits

- The files in `prs/` come from read-only planning agents. The lead checked the cut list, its hash and the patches; the other claims, sizes and times are not checked. Each PR checks its own facts before it locks.
- 13 audit records need a measurement first. A measurement uses real tokens, so it needs the owner's yes.
