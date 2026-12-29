# Playbook: teamwork (SLP)
Also called SLP: Supervisor, Lead, Peer. "teamwork" and "slp" both start this playbook.

A standing program: multi-day, many PRs, few owner turns. One in-session wave is [swarm](swarm.md); one job or a queue of PRs that runs on its own is [autonomous-run](autonomous-run.md); work one agent finishes in the session is not a program. The brief template, retry by cause and lease rules live in the `work` skill's `work-swarm.md`; follow them there.

| Role | Owns | Never |
|---|---|---|
| Owner | goal, priorities, cost, anything hard to undo | |
| Lead | one project: plan, split, dependencies, integration, acceptance | writes code a Peer owns |
| Peer | one bounded outcome and the judgment behind it | edits outside its scope, merges, spawns agents |
| Supervisor (optional) | watching how the work goes, across projects | edits code, decides architecture, accepts work, orders a Peer |

The Supervisor stands beside the Lead, not above it. The owner may talk to either.

Pick the smallest shape that fits:

| Work | Shape |
|---|---|
| Familiar and bounded | Lead → Peer builds → Peer reviews |
| Touches ownership, lifecycle or several modules | Lead → Peer advises on design (read-only) → Lead decides → Peer builds → Peer reviews |
| Hard to undo | two Peers advise without seeing each other's answer → Lead decides → build → review; the owner takes the irreversible part |
| Two or more projects at once | one Lead per project, one Supervisor beside them |

Rules for the whole run:

- **Start small:** one Lead, one Peer that writes, one that reviews. Add a Supervisor on the owner's request, or when two projects run at once.
- **Peer is one role, the brief sets the job:** build (`engineer`, `worker`), review (`verifier`, fresh context) or design advice (read-only).
- **Brief the outcome, not the answer:** mark each constraint `owner` or `design choice`. Evidence can reopen a design choice; only the owner drops an owner constraint.
- **A finding can change the plan:** a Peer that finds a wrong premise, before or during the work, stops there, keeps its branch and reports `BLOCKED (premise)` with evidence and one alternative, unless the operator rules let it finish another way inside its scope (`PASS (DESIGN deviation)`). The Lead answers the same Peer, then tells every Peer the decision affects. No evidence, no objection; having none is fine.
- **One writer per scope**, in its own worktree. Review only a fixed head SHA; a new push needs a new verdict, except a clean rebase the `git patch-id` rule in [autonomous-run.md](autonomous-run.md) carries it across.
- **What the request covers:** the Lead pushing the Log, and each Peer that builds pushing its own branch and opening its PR. Merging goes only through Land.
- **Wait for events:** act when a Peer reports, a PR changes or a stuck-after time passes. Wait on the host profile's `pr_wait` op, and use its `tick` op only for the stuck-after time. Do not log a check that found nothing.
- **The plan `## Log` is the only memory:** the Lead alone writes and pushes it, when a unit starts, reports, changes the plan, lands or is blocked. Each entry names the Peer, branch and head SHA, and carries what `work-swarm.md` asks of a spawn, retry or first publication (`published` or `unpublished`, stuck-after time). A fresh Lead resumes from the Log and git.
- **`WORKSPACE_PROTOCOL.md` (optional, repository root):** how strict reviews are, which model does which work, what only the owner decides. It can tighten the `check` lane and Land, never loosen them. Only the Lead and the Supervisor read it; the Lead copies what a Peer needs into its brief.
- **Supervisor:** looks for a repeated fix to one symptom, a design choice treated as a requirement, lost momentum and weak proof. It asks the Lead one open question (what it saw, the evidence, the question), or tells the owner. The Lead decides. It passes on an owner decision and checks that the Lead logged it.
- **Ask the owner only for a real decision:** a changed goal or cost, a step that cannot be undone, a product choice, or a PR Land leaves for review.

1. `brainstorm`: goal, units, and the evidence that proves each unit done.
2. `work full`: take one unit end to end before starting others.
3. `work full`: brief the next ready units, within the width cap.
4. `check full`: per PR, a fresh verifier reads the diff at its head SHA.
5. `git`: land through [shipping.md § Land](shipping.md#land); the owner gets what Land leaves.
6. `handoff`: once every unit has landed, close the plan after a clean final check, and push the close as you push the Log.
7. `retro`: list each review and step that changed nothing. Two programs in a row → propose removing it; the owner decides.

Reply: what landed against the goal, each PR's live state and verdict SHA, what was dropped and why, and the decisions waiting on the owner.
