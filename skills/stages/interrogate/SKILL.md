---
name: interrogate
model: opus
description: "Adversaries try to break a change; a finding counts only when a run proves it. Use for \"interrogate\", \"stress test this\", \"tear this apart\", \"adversarial review\". Reports, never fixes."
argument-hint: "[scope: branch, PR, files] [adversaries and models]"
metadata:
  version: "1.0.0"
---
# Interrogate: Break It, With Proof
Adversaries attack a change. Only what a run shows survives. "No verified findings" is a good answer.

- Done when: every reported finding carries the command and the output you saw when you reran it, and every dropped one is counted.
- Writes: nothing in the repository, the plan or the PR. Repros stay in each adversary's own worktree. Report; do not fix.
- Not a gate: it gives no verdict and closes no phase. `check` does that, and a missing requirement, which has no failing command, belongs to its Spec axis.

## Process
1. **Fix the scope.** What the user names, else the diff from the merge base with the base branch through the working tree. Record `base_sha`, `head_sha` and whether uncommitted changes are included.
2. **State the intent** with `in-your-own-words`, from the user's message, the plan's Goal, the commits and the PR description. Unclear → ask before spending anything.
3. **Send adversaries.** Two by default, in one message, in the background, built per the `work` skill's `work-swarm.md` reference. Each gets its own worktree at `head_sha`, with the scope's uncommitted changes copied in, and one part of the attack surface to start from: input and edge values, state and ordering, failure halfway through, or the callers of what changed. No adversary sees another's output. No sub-agents here, or a small diff → play one adversary yourself, in a worktree, and say so. The owner names several models → [references/panel.md](references/panel.md).

   > Break this change. Prove each finding with a run against the real code: a failing test, a repro script, or a command whose output shows the wrong behavior. Report for each: a title, the exact command, the output it printed, and the output the intent requires. Give each repro in full, so that it runs in a clean worktree at the same commit. Keep repros in your worktree; touch no shared state, network service or real data. Leave out anything you did not run: style, naming, structure, and risks that need a future change to matter. No findings is a valid result.

4. **Rerun every finding yourself,** in a clean worktree at `head_sha`. Keep it when the output shows the failure and the failure breaks the intent. Run it at `base_sha` too: a failure that was there before is reported as older, not as caused by this change. One that the plan or the changelog already accepts is reported with that line. Drop the rest. Merge findings with one root cause.
5. **Clean up.** Copy each surviving repro into the report, then remove the worktrees you made.

## Output
- **Intent** — the restatement, with the scope and both SHAs.
- **Findings** — worst first: title, command, output seen, output the intent requires, who found it, `new`, `older` or `accepted`. None → "no verified findings", with what was attacked.
- **Dropped** — per adversary, how many and why.

Defer to: `check` (gate, Spec and Standards review), `hunt` (the cause of a finding), `work` (the fix), `arena` (comparing designs).
