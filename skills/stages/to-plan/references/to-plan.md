# Playbook: to-plan
Turn the locked `## Goal` of `.monows/plans/active/{slug}.md` into `## Phases and Verification` in that same file. `to-plan` runs only for `high-risk`; a `normal` plan → stop and route to `work full phase main` (lock already wrote its phase). Requires a non-empty active plan with a complete Goal; ambiguous → `brainstorm refine`; `zstack-cli plan next` prints `draft` → `brainstorm lock` first, since a plan with phases can no longer be locked. IF several are active and the request names none → list them and stop. Arguments: `full` (whole plan) or `phase {slug}` (write one phase; all phases enter the block in one call, step 7, and none can join later).
## Section Shape
Add `constraints:` and `recovery:`, and waves per phase.

```markdown
## Phases and Verification
- approach: <chosen path and why; the rejected alternative>
- risks: <risk → mitigation; stop and recovery condition>
- seams: <public interfaces where behavior is tested; existing ones first>
- at once: <tasks per wave, or none>; files: <owner → files>
- agent time: <role> p50 <min> over <n> runs, or too few runs; longest path <tasks>
- phase_slug: `<slug>`
  status: planned
  - goal: R1, R2 | depends_on: none
  - surfaces: <touched> | avoided: <untouched>
  - escalate_when: <condition that stops the phase and asks the owner>
  - wave 1:
    - T1 <task> (owner: <agent or role>, writes <files> only) — output: <expected result> — check: `<command>` — stop_if: <condition>
  - phase check: `<command>` `<command>`
```

Write `status:` directly under `phase_slug:`, indented two spaces with no bullet. Values: `planned|in-progress|checked|done`.

After a phase/task definition is written, it is immutable; work/check/handoff may change only that phase's lifecycle status in this file. Do not add task status fields. `## Log` is the sole task execution-status source; never write parallel task/phase state anywhere else.
## Steps
1. **Read the Goal** — requirements, non-goals, lane, and the validation expectations (`success_signal:`, each `acceptance:`).
2. **Approach** — the smallest viable path, the rejected alternative, risks and recovery.
3. **Phases** — split only for dependency, risk, or independent verification; each phase leaves the system usable. **Outcome-oriented execution:** one that cannot says so in `approach:` and names the phase that repairs it; write no throwaway compatibility code. A requirement only the owner can accept by looking (look, feel, motion) → put that owner look in the first phase, on a tracer that renders enough of the real surface to judge it; later phases depend on it.
4. **Tasks** — every task traces to a requirement; planning never adds product behavior. Same wave only for tasks that can proceed independently. **Sequence verifiable units:** vertical tracer bullets (one thin path through every touched layer, one context window each); prefactor first; a wide mechanical refactor is its own task.
5. **Seams** — prefer existing interfaces; confirm a new seam with the user.
6. **Checks** — every task gets a command at a seam; a missing check is a planning blocker. `agent time:` copies `python3 scripts/agent-time.py` of the `retro` skill; never estimate one. Copy each requirement's acceptance command into a `phase check:` unchanged, character for character, as its own backtick span: on a locked plan every one must be a proof of some phase, and a longer command that contains it does not count.
7. **Write** — replace `approach: not-planned`; set `exact_next_action: work full phase {first-slug}`; then put every phase into the block with one call, each `phase check:` span a `--proof` and each `depends_on:` an `--after`; never write the block by hand. It runs every proof once at HEAD for `base:` (failures are expected there), and refuses a locked plan whose acceptance command is in no proof.

   ```bash
   zstack-cli plan new {slug} --phase <a> --classes output,unit,integration --proof '<cmd>' --phase <b> --after <a> --classes output,unit,integration --proof '<cmd>'
   ```
8. **Verify** — unique slugs, acyclic dependencies, statuses coherent with `## Log`, no second plan file; every requirement appears in some phase `goal:` and every `acceptance:` maps to a check; `zstack-cli plan next` lists the phases that can start.
