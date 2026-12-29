# Playbook: brainstorm (lock and refine)
Loaded by [brainstorm.md](brainstorm.md) for `lock` and `refine`.
## Plan Skeleton
`zstack-cli plan new {slug} --lane <lane>` writes a draft: the `zhrn-plan` block, which only `zstack-cli plan` writes, and a title line. Write this shape under the block, with no second frontmatter, and never rename its headings: the verbs read `## Goal` and `## Log` by name. The guard refuses to add or change a plan without a block.

```markdown
# <Title>

## Goal
- outcome: <observable result>
- success_signal: <measurable check that proves the outcome>
- actors: <who uses or is affected by the change>
- authority: <owner decision, spec, or source files>
- assumptions: <what you assumed without asking, or none>
- requirements:
  - R1: <falsifiable requirement> | acceptance: `<command>` | source: <authority>
- non-goals:
  - NG1: <explicit exclusion>

## Phases and Verification
- approach: not-planned

## Log

## Validation

## Current State and Next Action
- active_phase: none
- lifecycle_status: planned
- blockers: none
- open_items: none
- exact_next_action: to-plan
```

For `normal`, write the phase too and route straight to `work`:

```markdown
## Phases and Verification
- approach: <one line: chosen path; rejected alternative>
- at once: <tasks per wave, or none>; files: <owner → files>
- agent time: <role> p50 <min> over <n> runs, or too few runs (`scripts/agent-time.py` of the `retro` skill); longest path <tasks>
- phase_slug: `main`
  status: planned
  - goal: R1, R2 | depends_on: none
  - surfaces: <touched> | avoided: <untouched>
  - phase check: `<each requirement's acceptance command, copied unchanged>`
```

with `exact_next_action: work full phase main`. Each later section belongs to its stage. `## Log` is the sole task execution-status source. Once lock (normal) or `to-plan` (high-risk) defines phases and tasks, those definitions are immutable: a refine never alters them or resets history.
## The Run Contract
The lock records the Goal by its hash, how far the run goes, who decides and who accepts. A draft gets it once, before its phases. A plan whose phases came first has no contract and can never get one: it works as before, its Goal is not bound, and `close` asks only for the gates.

- `--until verified|pr|merged|live`: the last state the owner asked for; the request does not say → `verified`, the one that takes no outward action, written under `assumptions:` (an `autonomous-run` asks instead). Only `live` adds stops, a deploy yes, an accept yes and a live check (`handoff.md` § Runs Until Live); nothing checks that a run reached `pr` or `merged`.
- `--decides <role> --accepts <role>`: who says yes to the Goal and the deploy, and who accepts the result; one person may hold both (`owner owner`). A role is a lower-case word, never `agent`.
- `--by <role>|agent`: who confirms the Goal. `agent` only when the request is clear, and the Goal then needs its `assumptions:` line. Two readings that would give different results → ask the owner first, every question in one round, and confirm with `--by <the decides role>`. "Build A" from `sharpen` is that role's yes to a Goal that says no more than A.

`zstack-cli plan lock --until pr --decides owner --accepts owner --by owner` prints the Goal, the contract and their hash, writes nothing and exits 1. The `proof R<n>:` lines are the only commands that must pass before the close: one of the Goal that is missing there would never run, so fix its line first. Read what it printed, or show it to the owner and wait for the yes, then run the same command with `--confirm <hash>`. Any later byte changed in the Goal needs a new yes.

`--by` is a declaration, not a proof: the CLI checks the role's name, not who typed it, so an agent can type an answer under the owner's role. The line shows in the diff. Never write a yes the owner did not give.
## Steps
Before step 4 (in `brainstorm.md`) asks its boundary questions, diagnose the Goal against the `poteto` skill's brief card, `references/brief.md`: fill a missing element yourself and write it under `assumptions:`; ask its diagnosis question, in step 4's one round, only when two answers would give different results.

5. **Slug** — short and stable. The canonical active path is `.monows/plans/active/{slug}.md`; never a second file for the same work.
6. **Project identity** — IF `.monows/PROJECT.md` is absent → copy `cli/docs/embedded/templates/project.identity.md` (consumer repo: `zstack-cli install`). Answer every question; the lock never completes while a `<...>` remains.
7. **Draft** — IF the active plan holds a `wayfinder` `## Map` whose every `Q` line is `decided` or `out-of-scope` and no `fog:` line remains → work in that file: keep `## Map` as the decision record, derive requirements from its decisions (`source: Q<n>`), and write the rest of the skeleton above (the lane's phase and `exact_next_action:`). Otherwise, IF a non-empty active plan already covers this work → stop and name it; a plan for other work does not block. Run `zstack-cli plan new {slug} --lane <lane>` (over a file with no block it adds the block and keeps the text) and write the skeleton with `## Goal` filled. Until step 11 the block's `lane:` may still change, by hand (with approval).
8. **Refine** — edit only `## Goal`; update `.monows/PROJECT.md` IF what the project is or how it is verified changed. Lane, `until` and roles stay as locked; another lane or end → `handoff` abandons this plan and a new one starts.
9. **Self-review** — no `<...>` left; under `requirements:` only `  - R<n>:` items, a wrapped line indented four spaces; requirements falsifiable, each with `acceptance:` naming at least one backticked command before `| source:`; `success_signal:` checkable; Goal parts agree. In `acceptance:` put nothing but commands in backticks: each span becomes a proof (`check-validation.md` § Proof re-execution contract, in the `check` skill). The lock refuses a Goal with no `R<n>:` line, an `R<n>:` with no backticked command, or a leftover `<...>`; whether `outcome:`, `success_signal:` and `authority:` are there and make sense is yours to check.
10. **Review gate** — show the plan path, the answered `.monows/PROJECT.md`, and a decision summary; wait for approval before step 11, unless the user already asked to proceed ("build A" from `sharpen` counts), scope is bounded, and nothing destructive, outward-facing, or undecided remains.
11. **Lock** — confirm the contract (§ The Run Contract). `normal` → then add the phase, each acceptance command copied unchanged into its own `--proof`; `zstack-cli plan new` runs them once at HEAD for `base:`, so a failure there is expected, and refuses a missing one. `high-risk` → `to-plan` adds the phases.

    ```bash
    zstack-cli plan new {slug} --phase main --classes output,unit --proof '<acceptance of R1>' --proof '<acceptance of R2>'
    ```

    `refine` on a locked plan → a new goal yes instead: `zstack-cli plan answer goal yes --by <role>|agent` prints the Goal and its hash like the lock, and `--confirm <hash>` writes the yes. A new or changed acceptance command goes into a proof in the same commit, or the guard refuses it: `zstack-cli plan amend <phase> --classes <c> --proof '<cmd>'...`, listing every proof the phase keeps.
