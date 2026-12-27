---
name: poteto-mode
description: "Entry router: match a task to one of seventeen playbooks (feature, bug-fix, refactoring, perf-issue, research, shipping, ...) and run its skill steps as a todo list. Use when the route is unclear, or when the user asks to run teamwork or slp (a multi-day program of many PRs)."
argument-hint: "[task]"
metadata:
  version: "1.0.0"
---

Name the matched playbook first.

Ask the user only through the agent's question tool (Claude Code `AskUserQuestion`, Codex `request_user_input`, Pi `ask_user_question`, Gemini CLI `ask_user`, omp `ask`): ≤4 per call, recommended option first and labelled `(Recommended)`; plain text only without one.

| Task | Playbook |
|---|---|
| Build or change behavior | [playbooks/feature.md](playbooks/feature.md) |
| Error, crash, failing test, regression | [playbooks/bug-fix.md](playbooks/bug-fix.md) |
| Restructure code without changing behavior | [playbooks/refactoring.md](playbooks/refactoring.md) |
| Slow, latency, memory, throughput regression | [playbooks/perf-issue.md](playbooks/perf-issue.md) |
| Push one metric toward a target over many keep-or-revert attempts | [playbooks/hillclimb.md](playbooks/hillclimb.md) |
| Decide a design by building throwaway variants | [playbooks/prototype.md](playbooks/prototype.md) |
| Question, review, diagnosis, "how does X work"; nothing to change | [playbooks/investigation.md](playbooks/investigation.md) |
| Web research, read sources, deep dive into a topic | [playbooks/research.md](playbooks/research.md) |
| "Be ambitious", make a task deeper, "what would an expert do" | [playbooks/sharpen.md](playbooks/sharpen.md) |
| Get PRs green, address review comments, "check on PR X" | [playbooks/babysit.md](playbooks/babysit.md) |
| Land PRs, release, tag, publish, deploy, "is this worth a release" | [playbooks/shipping.md](playbooks/shipping.md) |
| Resume, "where was I", an active plan exists | [playbooks/session-pickup.md](playbooks/session-pickup.md) |
| Pause, "stop here", save state to resume later | [playbooks/pause-safely.md](playbooks/pause-safely.md) |
| Learn from recent sessions, retrospective | [playbooks/retro.md](playbooks/retro.md) |
| One in-session wave of parallel sub-agents, swarm | [playbooks/swarm.md](playbooks/swarm.md) |
| Multi-day program of many units or PRs, "teamwork", "slp" | [playbooks/teamwork.md](playbooks/teamwork.md) |
| Run a job, or a queue of PRs, on its own until verified, merged or live, "autopilot", "autonomous run" | [playbooks/autonomous-run.md](playbooks/autonomous-run.md) |
| Write or repair a brief, prompt or task description before a plan locks | [references/brief.md](references/brief.md): a card, not a playbook; apply it, no todo list |

Read the matched playbook. Open a todo list whose first items are its steps copied verbatim, in order. A step you choose not to do stays in the list as `skip: <reason>`; never drop it silently. No playbook fits → say so and ask which one applies.

Each step names a skill; that skill owns the procedure. Resolve it through the host's skill metadata. If a required skill is unavailable, report the missing dependency and stop.

Gated skill — `retro` — runs only from a playbook step here or when the user names it.

Defer to: the skill each playbook step names; `git` only on the owner's explicit request.
