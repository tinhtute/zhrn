# Playbook: feature
1. `brainstorm` — classify the lane and `lock` the Goal; fuzzy intent → `grill` first; a Goal whose decisions span sessions → `wayfinder` first, which hands its decided map to `lock`; a tiny request needs no plan and goes straight to `work bounded`; a high-risk lane runs `to-plan` before step 3.
2. `librarian` / `read` — prior art per [prior-art.md](../references/prior-art.md); skip for a tiny request; a wide-open design re-routes to the `research` or `prototype` playbook. **Foundational thinking:** get the data shape right before the logic; a new or changed interface, module, or data shape → `architect`, sketched from the caller's usage before types and internals.
3. `work full` — red → green per requirement; each `done` names its acceptance check; a runtime change is exercised once per the `check` skill's `check-exercise.md` reference and reported in the PR's `## Exercised`. **Redesign from first principles:** friction against the chosen shape (casts, always-present optionals, piling special cases) → do not bolt the change on; return to `architect` and redesign as if the requirement had been there from the start.
   - `deslop` — clean the lines this change added, before the check.
4. `check` — the lane's final mode per the `check` skill's `check.md` reference (`gate` for normal, `full` for high-risk or on request); an inconclusive or wrong-surface result is not a pass. A contested design (a close `Rejected:` call from `think`, or the owner disputed the shape) → ask the owner whether to run `interrogate` too, alone or as a multi-model panel.
5. `handoff` — when a plan exists: record Current State; close the plan after a clean final check.

Reply: the outcome, what you chose and why, the acceptance results, and the furthest delivery state reached.
