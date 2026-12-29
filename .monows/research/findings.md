# Out-of-scope findings

Things noticed while searching, checking, reviewing or evaluating a task that were outside its prompt but useful, outstanding or especially good for this system. Sorted by priority, then newest first.

Priority:
- 🔴 P1: affects correctness, security, or a CI check or guard that is wrong. Do soon.
- 🟡 P2: clear gain in speed, cost or fewer manual steps. Do when a slot opens.
- ⚪ P3: a good idea, tool or pattern worth trying; not urgent.

| # | Priority | Date | Finding | Found while | Why it matters | Where |
|---|---|---|---|---|---|---|
| 1 | 🔴 P1 | 2026-12-29 | Pre-commit proof timeout kills only `sh`, not its process group; a child of the proof can outlive it and hold the pipe (inferred from code, not reproduced) | repo audit, cli/src | the guard promises a hung proof cannot hold the commit; `cli/src/check/child.ts` already kills the group, the guard does not, and no test runs a hung proof | `cli/src/plan/guard.ts:1473` |
| 2 | 🟡 P2 | 2026-12-29 | `scripts/ci/test-notice-pin.sh` is run by no workflow, hook or gate list | repo audit, scripts/ci | the NOTICE.md attribution check never runs; wire it as a gate or delete it | `scripts/ci/test-notice-pin.sh` |
| 3 | 🟡 P2 | 2026-12-29 | About nine private git-spawn helpers with different exit-code and `GIT_*` env handling | repo audit, cli/src | a fix in one copy does not reach the others; e.g. `consumer.ts` strips repo-locating env, the guard does not | `cli/src/pr/may-merge.ts:27`, `cli/src/plan/gitread.ts:199`, `cli/src/plan/guard.ts:1426`, `cli/src/installer/consumer.ts:43` |
| 10 | 🟡 P2 | 2026-12-29 | `zhrn plan` verbs run proofs with no timeout at all (`Bun.spawn` then `await p.exited`) | planning the fix for #1 | a hung proof hangs `zhrn plan` gate or close forever; #1 fixes only the pre-commit guard | `cli/src/plan/verbs.ts:119` |
| 4 | ⚪ P3 | 2026-12-29 | Two report-only latency jobs on ubuntu; the `plan-latency-report` comment ("the gate lands with the plan verbs") is stale since `plan-latency-gate` exists | repo audit, CI | possible duplicate CI minutes; the report job also runs a before/after bench, so check overlap before merging them | `.github/workflows/cli-ci.yml:167`, `:185`, `:273` |
| 5 | ⚪ P3 | 2026-12-29 | Six `bun install --frozen-lockfile` steps in `cli-ci.yml`, one per job, no shared cache | repo audit, CI | a Bun cache would cut job time | `.github/workflows/cli-ci.yml` |
| 6 | ⚪ P3 | 2026-12-29 | Paths cited relative to another skill: `references/technical-writing.md`, `scripts/lint-prompt.sh` | repo audit, skills | the text names the owning skill, but a literal resolver lands on a missing file | `skills/poteto-mode/playbooks/shipping.md:23`, `skills/stages/handoff/references/handoff.md:16`, `skills/poteto-mode/playbooks/sharpen.md:6` |
| 7 | ⚪ P3 | 2026-12-29 | Same rule copied in three places: agent-time p50 and the question-tool rule | repo audit, skills | copies drift; point to one source as `technical-writing` does with its shapes file | `skills/reason/sharpen/SKILL.md:26`, `skills/stages/to-plan/references/to-plan.md:32`, `skills/stages/brainstorm/references/brainstorm-lock.md:41` |
| 8 | ⚪ P3 | 2026-12-29 | Good pattern: git-reading gates fail closed (`?.every(...) === true`), so a failed git call refuses | repo audit, cli/src | reuse for any new gate that reads git | `cli/src/pr/may-merge.ts:54` |
| 9 | ⚪ P3 | 2026-12-29 | Good pattern: one child runner forwards signals to the process group and keeps zhrn alive until the child exits | repo audit, cli/src | the model for finding 1 and any new spawn | `cli/src/check/child.ts` |
| 11 | ⚪ P3 | 2026-12-29 | Running the plan's proofs at HEAD left a stray 1-byte file `cli/f` (content `x`) in the checkout; source proof not yet pinned down | `zhrn plan new` base run | a test writes into the real repo instead of a temp dir | `cli/f` (removed) |
