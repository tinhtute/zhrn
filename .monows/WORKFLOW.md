# Repository Workflow

`AGENTS.md` is the entrypoint; stage procedures belong to the six installed workflow skills.

## Authority

Classify the request before mutation: read-only requests change nothing; change requests stay within the active stage and approved scope, and discovery grants no authority to fix adjacent findings. Repository docs, code, tests, and runtime behavior are the truth.

## Context

Resolve the selected stage through the host's skill metadata. Read only its primary reference and the companions it routes to, relative to that installed skill. Resolve repository data paths from the consumer root. Install brainstorm, to-plan, work, check, handoff and recall independently before upgrade. If a required skill or reference is unavailable, report the missing dependency and stop; retained legacy procedures are not a fallback. `zstack-cli` neither detects nor installs skills. A stage reads its reference once per session, then calls `zstack-cli plan next` before each plan transition, and the verb that makes it: `new` and `lock` for a draft and its run contract, `gate`, `block` and `unblock` for a phase, `answer` and `may-deploy` for the owner's answers and a deploy, `close` at the end, `base` to fill a missing base. The guard refuses to add or change a plan without a `zhrn-plan` block; `zstack-cli plan migrate` converts an older one.

| Stage | Reference in the installed skill’s references/ directory |
|---|---|
| brainstorm | `brainstorm.md` |
| to-plan (high-risk only) | `to-plan.md` |
| work | `work.md` |
| check | `check.md` |
| handoff | `handoff.md` |
| recall | `recall.md` |

`git` keeps its own procedure. None of the six stages above requires a named model; the host's current model runs it. Model use is a capability role: the lead decides and integrates; a researcher answers a narrow read-only question with explicit ownership; a reviewer or judge is independent of the author where the plan requires it. The guard cannot tell who typed a line: never write an answer under the owner's role that the owner did not give. Any capable model may fill a role. When work moves to another model or session, hand over a transfer brief: goal and scope, plan path and phase, source identity (HEAD SHA plus a hash of the tracked dirty diff and relevant untracked inputs), evidence pointers (files changed, last passing proof), open decisions, and the exact next action.

## Execution boundary

Reduced modes write nothing durable; durable stages write only the plan sections their procedure names. Every proof claim names real output. Lane → required proof, final check mode, and judge independence come from `check.md` § Lane Matrix alone. Cite procedures by section and step number, never line number. IF tooling and a procedure disagree → trust the repository and report the mismatch.
