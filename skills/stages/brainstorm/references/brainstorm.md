# Playbook: brainstorm
Owns only the plan's `## Goal` at `.monows/plans/active/{slug}.md`; a `high-risk` plan's phases belong to `to-plan`, code to `work`.
## Modes
A leading subcommand sets the mode; else infer it and ask only when truly ambiguous. Grill/interview/stress-test → route to `grill`; decisions that span sessions → route to `wayfinder`; IF that skill is unavailable → clarify through step 4 instead of stopping.

| Mode | Use for | Durable effect |
|---|---|---|
| `explore` (default) | Trade-off or recommendation | None |
| `lock` | Create the initiative, or lock a decided `wayfinder` map | One plan |
| `refine` | Change an active plan's scope | Same plan, Goal only; a locked plan needs a new goal yes |

`lock`/`refine`: read [brainstorm-lock.md](brainstorm-lock.md) now.

A reference implementation the user names is read before any shape is recommended.

**Zero-write rule:** explore creates no plans, reports, changesets, or markdown artifacts; a scratchpad prototype or model is none of these. Switch modes explicitly before writing.
## Lanes
Pick from uncertainty, impact, dependency and recoverability, never from file or line counts; record it in the plan block (`zstack-cli plan new --lane`).

| Lane | When | Plan |
|---|---|---|
| `tiny` | Known files, direct check, nothing hard to reverse | None |
| `normal` | One reviewable change, known verification | Goal + one phase (lock writes it) |
| `high-risk` | Data migration, public contract, security, dependent steps | Phases and waves via `to-plan`; every gate needs an independent judge |

`normal`: Goal + one phase `main`, no `to-plan`.
## Steps
1. **Classify** — mode, lane, risk, surfaces. `tiny` → stop and route to `work bounded`.
2. **Gather authority** — named sources, repo instructions, `grep -ri "<keywords>" docs/memory/`. Discovery clarifies scope, never expands it.
3. **Compare options** — 2–3 paths with trade-offs and a recommendation. Mark a hard-to-reverse trade-off `adr candidate` and dispatch the read-only `challenger` agent for it before the lock (never for other trade-offs; reuse the report `grill` already returned for the same trade-off); use its report (alternatives, strongest counterargument, reversal conditions) when presenting the choice.
4. **Clarify the boundary** — find facts yourself. Ask only when two readings of the request would give different results: every question in one round through the question tool (≤4 per call, recommended option first), and stop rather than invent a product decision. A requirement that reads two ways or clashes with another → the `sharpen` skill's `references/unclear.md` first. Otherwise set the Goal, write what you assumed under its `assumptions:`, and go on without a question. A deeper version of the task worth having is offered in that round, or in the final report when there is none; it never gets a question of its own. A Goal fuzzy end to end → `grill` first. `lock`/`refine` continue with steps 5–11 in `brainstorm-lock.md`.
