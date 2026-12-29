# Workflow Harness — Concept
The lifecycle skill chain (`recall, brainstorm, to-plan, work, check, git, handoff`; `git` lives in `tools/`) is a markdown-first lifecycle. The 6 spine skills are thin triggers that defer to references inside their installed skill directories. This doc locks the mental model.
## 4-Layer Model
- **harness** — no runtime: markdown plus git is the system of record.
- **workflows** — the lifecycle contract itself: `Intent → Plan → Trace → Proof → Handoff/Resume`. Tool-independent; describes what must happen, not how.
- **skills** — the 10 `SKILL.md` files under `skills/stages/`. The 6 spine skills (`brainstorm`, `to-plan`, `work`, `check`, `handoff`, `recall`) route to their own `references/{stage}.md`. Companions resolve within that skill; cross-stage transitions use host metadata and repository data paths use the consumer root. The skill's reference is read once per session; each plan transition then goes through one `zstack-cli plan` call (`next` first), and `zstack-cli` also installs and updates the managed doc set.
- **cli** — `zstack-cli`, the TypeScript/Bun binary with install / update / uninstall for the managed doc set, `plan` (the plan state machine), and the `check`, `git` and `pr` subcommands stages call. Plan guards run as `zstack-cli plan guard` from the git hooks and CI.

## Lifecycle
### Intent → Intake — `brainstorm`
A raw idea, notes, or files enter through `brainstorm`. It classifies the request into a risk lane (tiny / normal / high-risk) persisted in the plan block's `lane:` line and locks the result into one evolving plan at `.monows/plans/active/{slug}.md`, owning that plan's Goal section. `zstack-cli plan new` starts the plan as a draft and `zstack-cli plan lock` adds the run contract: how far the run goes, who decides, who accepts, and a yes to the Goal bound to its hash. After that the pre-commit guard refuses a changed Goal without a new yes, and a proof set that misses an acceptance command. A tiny request creates no plan and goes straight to `work bounded`. The lane lives nowhere else — no separate store exists.
### Story/Plan — `to-plan`
On the high-risk lane, `to-plan` writes the locked plan's Phases and Verification (approach and risks, then phases, waves, tasks, checks) into that same file and the phases into its block (`zstack-cli plan new --phase`). A normal plan skips it: `brainstorm lock` writes one phase `main` whose check is the Goal's acceptance commands.
### Trace — `work`
`work` executes the active phase wave-by-wave, verifying every task, and appends execution state to the plan's append-only Log section.
### Proof — `check`
`check` runs the automated gate, evaluates the required-proof matrix for the plan's lane (tiny/normal/high-risk), appends its evidence to the plan's Validation section and the verdict line to the block (`zstack-cli plan gate`); the pre-commit hook re-executes every proof of the gated phase itself at commit time and rejects false claims. Missing required proof always fails, naming the missing evidence. How much a check covers is its rung in `skills/stages/retro/references/encoding-invariants.md` (proof, model, property, example, judge); where it runs is its enforcement reach, declared separately.
### Handoff/Resume — `handoff`, `recall`
`handoff` updates the plan's Current State and Next Action directly and, on final clean closure, runs `zstack-cli plan close`, records an `absorb:` line and moves the plan from `.monows/plans/active/{slug}.md` to `.monows/plans/completed/{slug}.md`. `recall` rebuilds working context: `recall state` renders a session-start recap from Git state plus the plan alone; full `recall` adds recent transcripts and connected sources as leads labeled unverified, never written to the plan.

`git`, `retro`, `hunt`, and `think` sit outside this spine — see mapping table below. `hunt` diagnoses a concrete symptom (and triages issue/PR queues); `think` reasons about a decision and writes nothing, handing a result worth keeping to `brainstorm lock`.
## SDLC Stage Coverage
The workflow chain covers plan → code → verify → commit/PR, and the core lifecycle ends there: at a committed change, or an opened PR when the work calls for one. Deployment, release management, and production monitoring are explicitly **out of scope** for the chain: `check`'s automated gate and manual review end at a clean local verdict — nothing in `work`, `check`, or `git` merges to a release line, ships a build artifact, runs a release, or watches one in production. This is a declared non-goal. A run locked `until live` only records it: the owner's deploy and accept answers, whether a commit is still the approved one (`zstack-cli plan may-deploy`), and the result of the live check (`handoff.md` § Runs Until Live).

"Ship" means one thing in this repository: the optional `poteto` [shipping playbook](../poteto/playbooks/shipping.md), which lands already-verified PRs and then tags, publishes, or deploys, each step only on the owner's explicit request, except that its land step merges a PR it judged low risk when `AGENTS.md` opts in with `Auto-merge: low-risk`, and that the [autonomous-run playbook](../poteto/playbooks/autonomous-run.md) merges up to the `until` of the plan's run contract. It is an add-on that composes the skills above by name, not a stage of the chain and not a skill; preparing a branch or PR is `git`, not shipping. A real deploy target still needs its own agreed scope before the playbook grows past tag-and-publish.

A single bounded change needs one branch and one PR (or just a commit). Stack PRs only when a later change depends on an earlier unmerged one, or when the layers are independently reviewable; see the playbook's [Stacked or not](../poteto/playbooks/shipping.md#stacked-or-not) section.
## No Version Gate
There is no version gate. The only binary a stage calls is `zstack-cli`: `zstack-cli plan` once per plan transition (it checks the plan block, not a version), `zstack-cli check` in the check stage and Land (`zstack-cli check risk`), `zstack-cli git` in the `git` skill, and `zstack-cli pr state` and `zstack-cli pr may-merge` in the `poteto` autonomous-run playbook. `work full`, `check`, `handoff` and Land need the `zstack-cli` binary: if it, or the subcommand, is missing (a release older than the one that first carries `zstack-cli check` has none), or the platform is unsupported, the step reports the missing dependency and stops (fail closed; risk reads as needs-review and never auto-merges). Each spine skill reads its independently installed references. The host must expose all six workflow skills; a fresh repository clone alone does not supply that dependency. Missing required skills/references stop workflow execution with a dependency report, without a retained-procedure fallback.

`zstack-cli install` / `update` / `uninstall` manage the repository docs (fresh-overwriting WORKFLOW.md, conservatively retiring recorded legacy procedures, replacing the hash-guarded AGENTS.md block, writing PROJECT.md only when absent): a setup concern, not a per-stage one.
### Non-spine skills and a missing binary
`git` owns no plan sections, and `grill` writes nothing until a lock is approved. A missing `zstack-cli` binary is never a reason to refuse grilling an intent; the `git` skill never commits unscanned, so without `zstack-cli git scan` it stops rather than commits. The 6 spine skills keep markdown plus git as the system of record, but `work full`, `check`, `handoff` and Land stop without the binary.
## Thin-Trigger Template
Every one of the 6 spine skills follows this shape, ≤30 rendered lines including frontmatter:

```markdown
---
name: {skill-name}
description: {what the skill does and when to use it — skills.sh discovery and triggering read this line}
---

{Resolve the invocation mode when the stage has one, then} follow [references/{stage}.md](references/{stage}.md) inside this installed skill. Read `.monows/WORKFLOW.md` first if routing is unclear. Resolve cross-stage transitions through host skill metadata and repository data paths from the consumer root. Report a missing required skill or reference and stop; retained legacy procedures are not a fallback. Read the reference once per session, then call `zstack-cli plan next` before each plan transition; `zstack-cli` manages repository docs and plan state.

Defer to: {one line naming the skills this stage hands off to or resumes from}
```
## Skill ↔ Plan-Section Mapping
| Skill | Owns | Mechanism |
| :--- | :--- | :--- |
| `brainstorm` | Goal: outcome, success_signal, actors, requirements with `acceptance:`, non-goals (lane in the block); locks a decided `wayfinder` map in place; the run contract | skill reference + hand-edited markdown; `zstack-cli plan new`, `lock`, `answer goal` |
| `grill` | no plan sections, zero writes | non-spine; `skills/stages/grill/references/grill.md`; requires `in-your-own-words` and `reframe` (`skills/reason/`); hands off to `brainstorm lock` or `wayfinder` |
| `wayfinder` | partial Goal and `## Map` of one active plan until `brainstorm lock` | non-spine; `skills/stages/wayfinder/references/wayfinder.md`; one HITL decision per session; `zstack-cli plan new` for the draft |
| `to-plan` | Phases and Verification: approach, risks, tasks with `output:`/`check:`/`stop_if:`, `escalate_when:` on high-risk; every requirement traced to a check | skill reference + hand-edited markdown; `zstack-cli plan new --phase` |
| `work` | Log (append-only); `zstack-cli plan next` per transition | skill reference + `zstack-cli plan log` (one stamped Log line per entry) |
| `check` | Validation (append-only): proofs, `requirements:` coverage, `rollback_point:`; `zstack-cli plan gate` | skill reference + nested proof sub-bullets |
| `handoff` | Current State and Next Action, phase closure; the deploy, accept and live answers; `zstack-cli plan close`, or `zstack-cli plan abandon` when the owner drops the plan | skill reference + absorb line + `git mv` on completion |
| `recall` | console recap | `state`: git + plan reads only; full: also transcripts and connected sources, leads never written to the plan |
| `interrogate` | no plan sections, zero writes | non-spine; runs only when the owner asks; reports findings a run proves; panel `skills/stages/interrogate/references/panel.md`, merged by `zstack-cli check panel`; gives no verdict and closes no phase |
| `git` | no plan sections | enrichment optional, never blocking |
| `onboard` | no plan sections | non-spine; sets up a consumer repository once, writes only absent files and sections, never commits |
| `create-verification-skill` | no plan sections | non-spine; writes the project `verify-<app>` skill that `check-exercise.md` uses first |
| `create-formal-verification-skill` | no plan sections | non-spine; binds one code area to formal checks: the checks, a `verify-<domain>` skill, `.claude/rules/<domain>.md` and a `.monows/proof-policy.json` entry, on a branch after the owner's OK |
| `retro` | no plan sections, except an experiment-mode `.monows/plans/active/harness-improvement-{slug}.md` | non-spine; logic `skills/stages/retro/references/retro.md`, digest `skills/stages/retro/scripts/session-digest.py`, guard mode `skills/stages/retro/references/encoding-invariants.md`, experiment mode `skills/stages/retro/references/harness-improvement.md`, recurrence and new skill/rule/script `skills/stages/retro/references/codify.md`; never blocking on a missing binary |
| `hunt` | no plan sections | non-spine; loop and hypotheses in `skills/reason/hunt/SKILL.md`, fix/sweep `skills/reason/hunt/references/fix.md`, bisect/regression `skills/reason/hunt/references/bisect-regression.md`, triage mode `skills/reason/hunt/references/triage.md`; report-only unless a fix is requested |
| `think` | no plan sections, zero writes | non-spine; lenses `skills/reason/think/references/lenses.md`; hands off to `brainstorm lock`, `to-plan`, or `hunt` |
| `poteto` | no plan sections, zero writes | non-spine entry router; playbooks `skills/poteto/playbooks/*.md` compose the skills above by name |
