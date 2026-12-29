# Playbook: swarm
1. `brainstorm` — frame the wave: the outcome, the shape (partition, race or review panel) and the done predicate; work one agent finishes in the session runs sequentially instead.
2. `work full` — before spawning, load the `work` skill and read its `work-swarm.md` reference; separate per it: one owner per shared file, shared tooling lands first, one worktree per writer. An isolated worktree starts from the default branch and blocks rewrites of its base and local history, so each owner runs `git fetch` and switches to its own branch first; the PR owner's own-branch rebase and `--force-with-lease` rule (the PR-owner exception in work-swarm.md) still holds.
3. `work full` — spawn the wave in one message, in the background per the host profile (`zstack-cli runtime detect --json`: ops `spawn`, `background`, `isolation`), an explicit model per role (its role table) and a full brief each (its brief template).
4. `work full` — aggregate: a report is a claim; accept only after checking its source, diff and acceptance output; retry by cause, at most 2, then `blocked` (work-swarm.md Aggregate step 3).
5. `work full` — integrate one branch at a time, edit held shared files after, run the full phase check on the combined tree.
6. `check full` — an extra independent `check full` is required only for a `high-risk` wave that writes code that gets integrated, or on the owner's request: a `verifier` (a fresh-context judge, model from `models.json` `judges`) reads the combined diff, because the coordinator wrote the briefs and is not independent; any other wave, and read-only waves (research, review panel), skip it and take the lane's own check; verdict reuse: the `check` skill's `check.md` § Verdict Reuse.
7. `git` — commit, push or PR only when the owner asks.
8. `handoff` — record Current State; close the plan after a clean final check.

A design bakeoff (several candidates for one artifact) runs `arena` instead of steps 3–5.

A long or multi-day run of many units or PRs runs [teamwork.md](teamwork.md) instead.

Reply: units integrated, blocked and pending, with each one's model, branch and SHA.
