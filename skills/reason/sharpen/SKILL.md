---
name: sharpen
description: "Rewrite a task so it is done to a field-leading standard through one lens (depth, altitude, range), then lint the rewrite for raw material, instruments, a refutable assumption and an outside judge. Use for 'be ambitious', 'make this deeper', 'what would an expert do'."
argument-hint: "[depth|altitude|range] [task or prompt]"
metadata:
  version: "1.0.0"
---
# Sharpen: Same Goal, Higher Bar
## Outcome Contract
- Outcome: the user picks between the task as they gave it (A) and a deeper A; for the deeper one, one rewritten prompt they can copy, held to the standard a field-leading expert would use.
- Done when: the question in step 2 is answered or skipped by its rule and, for a deeper A, `scripts/lint-prompt.sh --lens <lens>` exits 0 on the rewrite.
- Authorization: rewrite only. Build A only on the answer "build A", or when the question is skipped for a bounded change and the user asked for the work itself; and never build the deeper version without the user's yes to the rewrite.

## Lens
Resolve from a leading subcommand, else the request.

| Lens | Use when | Read |
|---|---|---|
| `depth` (default) | Do this task really well | `references/depth.md` |
| `altitude` | The task is one step toward an outcome the user named | `references/altitude.md` |
| `range` | The work needs fields beyond the obvious one | `references/range.md` |

Depth keeps the goal and scope; drop any suggestion that makes the job bigger rather than better. Altitude and range may widen it, so state the widening in one line and let the user choose.
## Steps
1. Take the task after the subcommand, else the most recent request; none → ask for it in one line and stop. An existing feature (path, PR, plan) is a valid target: its code, tests and history are `Raw:`, and its current tests are the floor the `Judge:` must keep green. A requirement that reads two ways, or two that clash → [references/unclear.md](references/unclear.md) first; its questions go into the round of step 2, and are still asked, in one round, when step 2 skips its own.
2. Restate the task as A in one or two sentences, then ask one question with two options and stop until it is answered: **build A**, or **research a deeper A first** (a deeper version of this task, not a bigger one). Give each its agent time from past runs: the roles it would use with their p50 from `scripts/agent-time.py` of the `retro` skill, or "no measured runs yet"; never guess one or turn it into a time for the whole task. Skip the question when the user named a lens or asked for the rewrite, which picks the deeper A, and when the task is one bounded change, which is A: give A and its route in one line, and build it only if the user asked for the work itself.
   - "Build A" confirms the goal: route it through `poteto-mode` and do not ask for the goal again.
   - "Research a deeper A" → steps 3 to 5.
3. Name the field, then fill each slot from the lens reference with the actual thing, not the category. Unknown → say so; never invent a source or tool.
4. Write the rewrite in the user's voice with one labeled line per slot (`Field:`, `Raw:`, `Instruments:`, `Assumption:`, `Judge:`, `Pass:`, `Fail:`, plus the lens extras).
5. Pipe it to `scripts/lint-prompt.sh --lens <lens>`. Each `fail:` line names a slot to make concrete; fix and re-run until `ok`. A pass proves the slots are filled, not that they are right.

## Output
For A: the restated task and the route. For a deeper A: the field, one line per expert move, then the rewrite in a single fenced block and the lint result, and one line that says it is not built yet. On the user's yes to run it now or lock it as a plan for a new session, go to step 4 of `poteto-mode`'s sharpen playbook; never start it again from step 1.

Defer to: `think` (whether the task is worth doing), `brainstorm` (scope and plan).
