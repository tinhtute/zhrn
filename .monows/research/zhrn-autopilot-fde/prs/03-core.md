# PRs 3a and 3b: core-plan-model, run-contract

> Written by a read-only planning agent on 2026-12-22 against `8e6b5350` (0.49.0). It ran no test and changed nothing.
> Corrections made afterwards by the lead, which win over the text below:
> - Plan 3a, task T3 also removes `judge_profile` from `guard.ts` and `guard.test.ts` (line list in [01-02-cut-and-names.md](01-02-cut-and-names.md), HAND-OFFS).
> - 4a (`policy-record`) touches `guard.ts` before 3a starts.
>
> Revised on 2026-12-22 after the owner's review, in place below:
> - The replay script and its corpus move to PR 1b ([01b-03c-behaviour-and-tests.md](01b-03c-behaviour-and-tests.md)). The baseline is the release cut after PRs 1 and 4a, not 0.49.0. Where the text below says "0.49.0" for the replay, read that release.
> - #449 added the `abandon` line, so it is part of today's format. Line numbers are from `8e6b5350`; find code by name.
> - 3b: a clear request needs no goal confirmation from the owner, the deploy yes is bound to one commit, and an `until: live` plan closes only after a check of the live version.
> - 3b starts nothing until 3a is merged. The owner releases and installs after 3b, because older versions refuse plans in the new form.

PR 3 "New core in the CLI": trace, design, split, and two plan specs. All of it comes from reading HEAD 8e6b5350. I ran no test, build or measurement. "Unmeasured" marks what I could not check.

**Two corrections to the brief**
- check, git and pr verbs read no plan state at HEAD. The duplicate parsing is inside cli/src/plan. So "one model for plan, check, git and pr" means one model inside plan/, open to the others later.
- PR 3 is too big to review as one. Split it into 3a (one model) and 3b (run contract), 3a first. That makes nine plans, not eight.

---

# TRACE

**Writers of plan state**

| Path | Writes |
|---|---|
| verbs.ts:430 new | block (lane, base, phases, p lines) |
| verbs.ts:526 gate, :562 amend, :579 close, :596 block/unblock | one record line |
| verbs.ts:642 base | base line plus one Log line |
| verbs.ts:675 log, :748 baseline | Log lines; baseline never parses the block |
| verbs.ts:885 migrate | block over old text |
| merge.ts:76, :115 | merged block, merged body |

**Readers**

| Path | Reads |
|---|---|
| guard.ts:656 checkBlock | whole block, old side, merge parents |
| guard.ts:836-1015 | block-less plans: Validation, Log, lane |
| guard.ts:533, :1235-1279 | its own scans of `## Log` (base write, owner approvals) |
| guard.ts:636 profileRefusal | Validation entries |
| migrate.ts:80 readOld | frontmatter, phases, Validation |
| baseline.ts:9-105 | Log, gate commands, active phase |
| verbs.ts:164 nextLine, :177 statusText | block only |
| trailer.ts:36 trailerPhase | block only |
| select.ts:24 | file names only |

**Outside plan/**
- check/formal.ts:10 imports only argument parsers from plan/guard.
- check/panel.ts:7 states it imports nothing from src/plan.
- check/risk.ts reads AGENTS.md and the policy path.
- pr/state.ts:37 reads gh JSON.
- installer/install.ts:57-76 counts plan files.
- scripts/install-git-hooks.sh parses no plan text; it calls the guard.
- cli.ts:2-5: the plan path must import nothing from check, git or pr (latency).

**Dominant paths**
- next, status, gate and trailer need only the block: phases, current proof set, last v line. Body sections must therefore be lazy.
- The guard needs the block on several sides, plus Log and Validation only for judged lines.

**Duplicate rules to merge**
- isDone (verbs.ts:139) and phaseDone (trailer.ts:24).
- LANE_CLASSES (migrate.ts:46) and REQUIRED_CLASSES (guard.ts:122).
- Four separate Log scanners.

---

# FORMAT DECISION

**Stay on version 1 and add lines. No version 2.**
- 0.49.0 refuses an unknown line in a v1 block as malformed (block.ts:191, :307), so old installs fail closed.
- 0.49.0 reads a `zhrn-plan: 2` marker as "absent" (block.ts:237) and lets it through, so a new version would fail open.

**Byte-compatible:** marker, delimiter, lane, base, phase, after, p, v, close and abandon lines, proofSetHash, append-only rule. Every existing block serialises to the same bytes.

**Later PRs add no line kind**
- PR 4: the formal-check record is its own file. Classes property, model and proof already exist (types.ts:28).
- PR 7: uses `until: live`, `a: deploy` and `a: live`, all added here.
- PR 8: compares the code hash in PR 4's file. The v line already names the judged commit.

---

# TYPES

**types.ts, 3a**
```ts
export interface BlockError {
  ok: false
  reason: 'absent' | 'malformed' | 'unsupported'
  line: number; field: string; rule: string
}
```
`unsupported` = the opening frontmatter has a `zhrn-plan:` line that is not exactly `zhrn-plan: 1` on line 2. Every consumer of `reason` becomes an exhaustive switch, so typecheck finds a missed path.

**model.ts, 3a (new; imports only block, baseline, types)**
```ts
export interface Requirement { id: string; text: string; checks: string[]; source: string | null }
export interface Goal {
  bytes: string            // exact section bytes, see contractHash
  outcome: string | null
  successSignal: string | null
  requirements: Requirement[]
  nonGoals: string[]
}
export interface LogEntry {
  line: number; raw: string
  at: string | null; phase: string | null; task: string | null
  kind: string | null; text: string
}
export interface ValidationEntry {
  raw: string; phase: string | null
  field(name: string): string | null
}
export type PhaseStatus = 'open' | 'blocked' | 'stale' | 'changes' | 'done'
export interface PhaseState {
  name: string; after: string[]
  set: ProofSet | null; last: VLine | null
  status: PhaseStatus      // stale = last v line judged an older proof set
}
/** Lazy: a section is scanned on first call. Also serves block-less text. */
export interface PlanBody {
  goal(): Goal | null
  log(): LogEntry[]
  validation(): ValidationEntry[]
}
export interface Plan extends PlanBody {
  block: Block; end: number
  phases(): PhaseState[]
  phase(name: string): PhaseState | null
}
export function readBody(text: string, from: number): PlanBody
export function readPlan(text: string): { ok: true; plan: Plan } | BlockError
export function phaseDone(block: Block, phase: string): boolean
export function approvable(verdict: Verdict): boolean
export const REQUIRED_CLASSES: Record<Lane, readonly ProofClass[]>
```

**types.ts, 3b**
```ts
export const UNTIL = ['verified', 'pr', 'merged', 'live'] as const
export type Until = (typeof UNTIL)[number]
export const ASKS = ['goal', 'deploy', 'accept', 'live'] as const   // live = the check after the deploy
export type Ask = (typeof ASKS)[number]

/** Header lines after base, before phases; both or neither:
 *  until: <until>
 *  roles: <decides> <accepts>      role names [a-z0-9][a-z0-9-]*, never a person
 *  "agent" is reserved: it may answer goal and live, never deploy or accept */
export interface Contract { until: Until; decides: string; accepts: string }

/** a: <ask> <seq> <yes|no> <role> <40-hex sha> <12-hex contract hash>
 *  seq counts per ask; highest wins; the date comes from git */
export interface AnswerLine {
  kind: 'a'; ask: Ask; seq: number; answer: 'yes' | 'no'
  by: string; sha: string; contractHash: string
}
export type BlockRecord = ProofSet | VLine | AnswerLine | EndLine   // EndLine = close or abandon
export interface Block {
  version: 1; lane: Lane; base: Base | null
  contract: Contract | null
  phases: Phase[]          // may be empty only with no p, v or close record; abandon is allowed
  records: BlockRecord[]
}
```

**model.ts, 3b**
```ts
/** First 12 hex of SHA-256 over bytes: "until: …\nroles: …\n" + Goal.bytes */
export function contractHash(contract: Contract, goal: Goal): string
export function lastAnswer(block: Block, ask: Ask): AnswerLine | null
/** true when the last answer is yes and its hash is the current one */
export function answered(plan: Plan, ask: Ask): boolean
/** the paths that differ between the approved commit and `sha`, minus this plan's own file;
 *  empty = `sha` is what the owner approved */
export function changedSinceApproval(plan: Plan, sha: string, diff: (a: string, b: string) => string[]): string[]
```
Goal.bytes = the lines after `## Goal` up to the next `## `, trailing blank lines dropped.

**Where each part of the contract lives**

| Part | Place |
|---|---|
| Restated goal, requirements, checks | `## Goal`, bound by the hash |
| How far | `until:` |
| Who decides, who accepts | `roles:` |
| Goal set | `a: goal … yes`, by the owner's role, or by `agent` when the request is clear |
| Assumptions the agent made | an `assumptions:` line in `## Goal`, bound by the hash |
| Stop before deploy | constant rule of `until: live`, not a field, so it cannot be switched off |
| Approved commit | the sha on `a: deploy … yes` |
| Live version checked | `a: live … yes`, written after the deploy |
| PR open, merged | not stored; git and gh answer it |

**Life of a plan**
1. Draft: `zhrn plan new <slug> --lane L`, no phases. Also holds high-risk skeletons and wayfinder maps.
2. Locked: `zhrn plan lock --until U --decides R --accepts R`. Without `--confirm` it prints the Goal and its hash, writes nothing and exits 1. With `--confirm <hash>` it writes the contract and `a: goal 1 yes` together. For a clear request the agent does this itself with `--by agent`, and the Goal must then carry an `assumptions:` line (`none` is a valid value). When two readings would give different results, it asks the owner first, all questions in one round.
3. Phased: `zhrn plan new <slug> --phase …` on a block with no phases, once. This also sets base.
4. Gated, then closed, as today.
- After a Goal edit: `zhrn plan answer goal yes --by R --confirm <hash>`.
- Deploy and accept: `zhrn plan answer deploy|accept yes|no --by R --sha S`. Before asking, bring the base branch into the PR, so the approved commit is what will land.
- Before the merge and before the deploy: `zhrn plan may-deploy --sha S` exits 0 only when both answers are yes on the current hash and nothing but the plan file changed since the approved commit.
- After the deploy: `zhrn plan answer live yes|no --by agent --sha S`, then `close`. This lands as a small follow-up PR that holds only the plan. A `no` means the deploy was rolled back, and the plan stays open.

**Proposal for PR 4 (PR 4 owns it, path included)**
```ts
interface FormalCheck {
  version: 1; domain: string; command: string
  class: 'property' | 'model' | 'proof'
  covers: string[]    // path globs
  codeHash: string    // SHA-256 over sorted "path blobId" of covered files
  sha: string         // commit it passed on
}
```

---

# REPLAY AGAINST 0.49.0

**File:** cli/tests/replay/plan-history.ts. It compares live, with no stored goldens.
1. `git archive <release> cli/src models.json` into a temp folder. `<release>` is the tag cut after PRs 1 and 4a.
2. Import the old and the new plan/guard.ts in one process.
3. For each commit, call `runGuard(['--range', '<sha>^1..<sha>', '--no-proofs'], ctx, deps)` on both (guard.ts:1679). runProof throws, so no proof can run.
4. Compare exit code and output.
5. For each distinct plan blob (421 up to `8e6b5350`), compare parse result, re-serialised bytes and the next line.

**Corpus:** 354 non-merge commits plus 54 first-parent merges that touch `.monows/plans`, up to 8e6b5350: 408. Up to `2eeffd6c` it is 355 plus 55, which adds the first `abandon` line. PR 1b counts again at the release and asserts that number.

**Differences:** plan-history.expected.tsv lists class, predicate, exact new answer, count and reason. An unlisted difference, an unused class or a wrong count fails.

**Under 300 s:** one process, no CLI spawn per commit, no proofs. The script fails past 240 s, the pattern in test-formal-pilot.sh:167. A run by hand over the 408 commits took 11 s for both versions, six at a time.

**Where it runs:** CI job plan-guard-range (cli-ci.yml:145), which has full history and Bun. risk-history.ts is local only because it needs full history.

---

# PLAN 3a

**SLUG** core-plan-model | **outcome:** all plan state is read through one model, and a plan with an unknown format version is refused on every path, with no other change in answers. | **success_signal:** the replay reports 0 differences from 0.49.0. Lane high-risk.

**REQUIREMENTS**
- R1: every plan verb, the three guard modes, merge and migrate refuse an unknown version and leave the file unchanged. acceptance: `cd cli && bun test tests/unit/plan/unsupported.test.ts` (new)
- R2: only block.ts, model.ts and baseline.ts parse blocks or the Goal, Log and Validation sections. acceptance: `cd cli && bun test tests/unit/plan/one-reader.test.ts` (new)
- R3: same answers as 0.49.0 on the whole corpus, zero exceptions. acceptance: `cd cli && bun tests/replay/plan-history.ts` (from PR 1b)
- R4: the replay catches a broken rule. acceptance: `cd cli && bun tests/replay/plan-history.ts --self-test`
- R5: existing plan behaviour holds. acceptance: `cd cli && bun run typecheck && bun test tests/unit/plan`; `bash scripts/ci/test-plan-guard.sh`; `bash scripts/ci/test-plan-merge.sh`
- R6: formal checks and invariant rows still bind to real code. acceptance: `bash scripts/ci/test-formal-pilot.sh`; `bash scripts/ci/test-formal-pilot.sh --check-report`; `bash scripts/ci/test-plan-invariants.sh`
- R7: latency holds. acceptance: `bash scripts/ci/bench-plan-latency.sh --gate`, run alone, with the 25 ms limit and release build from PR 1c

The formal pilot has a 240 s budget. Other script runtimes are unmeasured. Do not use the full `bun test` as an acceptance: 215 s alone, 308 s with three at once.

**NON-GOALS:** contract, new lines or verbs; refusing block-less plans; wiring check, git or pr to the model; releasing; deleting any tracked file.

**TASKS**

| Task | Role | Writes only | Produces | Check | Stop if | Waits |
|---|---|---|---|---|---|---|
| T1 | engineer A | plan/types.ts, block.ts, model.ts (signatures frozen), block.test.ts, new model.test.ts, formal/plan-block, plan-types, new plan-model | `unsupported`, model | `cd cli && bun test tests/unit/plan/block.test.ts tests/unit/plan/model.test.ts` | an existing block re-serialises differently | none |
| T3 | engineer A | plan/guard.ts, trailer.ts, their tests, formal/plan-guard, plan-trailer, test-plan-guard.sh | guard on the model | `cd cli && bun test tests/unit/plan/guard.test.ts tests/unit/plan/trailer.test.ts` | replay differs | T1 |
| T4 | engineer B | plan/verbs.ts, merge.ts, migrate.ts, baseline.ts, refuse.ts, their tests, formal/plan-verbs, plan-merge, plan-migrate, plan-baseline, plan-refuse, test-plan-merge.sh | verbs on the model | `cd cli && bun test tests/unit/plan/verbs.test.ts tests/unit/plan/merge.test.ts tests/unit/plan/migrate.test.ts` | replay differs, or model.ts needs a new signature | T1 |
| T5 | engineer A | unsupported.test.ts, one-reader.test.ts | cross-path tests | R1 and R2 commands | a path still reads unknown as absent | T3, T4 |
| T6 | lead | shared files below | rows, CI step, docs | R6 commands | none | T5 |

- T3 and T4 run at once. They share no file. The former T2, the replay script, is done in PR 1b.
- T3 and T4 rewrite a module from scratch where that is shorter, and merge the duplicate rules listed under TRACE. The replay and the list from 1b judge the result.
- **Lead only:** .monows/research/tla-ts/README.md, scripts/ci/plan-invariants.tsv, AGENTS.md, .github/workflows/cli-ci.yml, cli/docs/CONTRACT.md.

**FACTS**
- Paths that read an unknown version as absent today:
  - guard.ts:1489, :1509, :1536, :1569, and :1598 (skips silently)
  - verbs.ts:253, :491, :889, and verbBaseline :748 (no parse)
  - migrate.ts:158
  - merge.ts:180-201
- No past blob has an unknown marker (0 of 421), so R1 adds no replay difference.
- baseline.ts:32 must stay import-free, because guard.ts loads it.
- model.ts must not import guard.ts, or `next` loads the guard.

**PINS**
- block.test.ts:238 pins unknown version as absent.
- report.ts:66-70 needs one Triage row per file in cli/src, so model.ts needs a row and a TRIAGE.md.
- tla-ts checks extract real code from merge.ts and verbs.ts, so moving nextLine or isDone can break extraction.
- plan-invariants.tsv rows cite test names with `-t`; counts are pinned at test-plan-invariants.sh:56.
- The AGENTS.md gate list needs the replay command.

**RISKS**
- A moved scanner changes an edge case. The replay shows it.
- Body reads slow `gate` or `next`. R7 shows it, but only locally: the CI job is report-only on Ubuntu.
- The 240 s budget may flake on the CI runner. Watch the first runs.

**OPEN:** none.

**SIZE:** about 25 files, +750/−400 (estimate).

---

# PLAN 3b

**SLUG** run-contract | **outcome:** a run carries one contract from requirement to production, and a plan without a block is refused until migrated. | **success_signal:** the lock is refused until the goal is set, a live run cannot close without the deploy yes on the approved commit and a check of the live version, and the replay shows only the `no-block` and `ready-set` classes. Lane high-risk.

**REQUIREMENTS**
- R1: the new lines round-trip, and every old block keeps its bytes. acceptance: `cd cli && bun test tests/unit/plan/contract.test.ts` (new)
- R2: lock writes nothing without `--confirm` and the current hash. It refuses a missing `--until`, a leftover `<…>`, a requirement with no backticked command, and `--by agent` on a Goal without an `assumptions:` line. acceptance: `cd cli && bun test tests/unit/plan/lock.test.ts` (new)
- R3: the guard refuses a contract plan whose Goal, until or roles differ from the last confirmed hash. acceptance: `cd cli && bun test tests/unit/plan/contract-guard.test.ts` (new)
- R4: in a contract plan with phases, every acceptance command is in a current proof set, so an amend cannot drop one. acceptance: same file as R3
- R5: an `until: live` plan cannot close without `deploy yes` from decides and `accept yes` from accepts on the current hash, and a later `live yes`. `agent` cannot answer deploy or accept. acceptance: `cd cli && bun test tests/unit/plan/stop.test.ts` (new)
- R6: the guard refuses a commit that adds or edits a block-less plan. Migrate in place still passes, and completed/README.md is exempt. acceptance: `cd cli && bun test tests/unit/plan/no-block.test.ts` (new)
- R7: only two classes differ from the baseline: `no-block`, and `ready-set` for the longer `next` line of R12. acceptance: `cd cli && bun tests/replay/plan-history.ts`
- R8: 0.49.0 and `<release>` refuse every new-form plan. acceptance: `cd cli && bun tests/replay/plan-history.ts --forward`
- R9: a block without a contract behaves as today. acceptance: `cd cli && bun test tests/unit/plan`; `bash scripts/ci/test-plan-guard.sh`
- R10: draft, lock, phase, gate and close work in a throwaway repository. acceptance: `bash scripts/ci/test-plan-consumer.sh`
- R11: `may-deploy` and the live answer refuse a commit in which anything but the plan file changed after the approved commit, and accept one where only the plan file changed. The close reads the commit on the live line, not HEAD, because other PRs may have merged since. acceptance: same file as R5
- R12: `next` lists every phase that can run now, also when another phase is blocked. acceptance: `cd cli && bun test tests/unit/plan/verbs.test.ts`

**NON-GOALS:** running a deploy or a rollback (PR 7); formal-check files (PR 4); stale refusal (PR 8); enforcing pr or merged; starting or watching agents; releasing.

**TASKS**

| Task | Role | Writes only | Produces | Check | Stop if | Waits |
|---|---|---|---|---|---|---|
| T1 | engineer A | plan/types.ts, block.ts, model.ts, trailer.ts, block, model, trailer and contract tests, formal/plan-block, plan-model, plan-trailer | grammar, hash, trailer names (frozen) | `cd cli && bun test tests/unit/plan/contract.test.ts tests/unit/plan/trailer.test.ts` | old bytes change | none |
| T2 | engineer A | plan/guard.ts, guard.test.ts, contract-guard.test.ts, no-block.test.ts, formal/plan-guard, test-plan-guard.sh | new guard rules; old-shape reader (guard.ts:836-1015) removed | `cd cli && bun test tests/unit/plan/guard.test.ts tests/unit/plan/contract-guard.test.ts tests/unit/plan/no-block.test.ts` | an existing plan at HEAD is refused | T1 |
| T3 | engineer B | plan/verbs.ts, refuse.ts, index.ts, migrate.ts, merge.ts, select.ts, their tests, lock.test.ts, formal/plan-verbs, plan-merge, plan-migrate, plan-refuse, test-plan-merge.sh | lock, answer, draft `new`, merge of `a` lines | `cd cli && bun test tests/unit/plan/verbs.test.ts tests/unit/plan/lock.test.ts tests/unit/plan/merge.test.ts tests/unit/plan/migrate.test.ts` | `next` passes 40 tokens or a refusal passes 160 bytes | T1 |
| T4 | engineer B | stop.test.ts, tests/replay/*, test-plan-consumer.sh, bench-plan.sh, bench-plan-latency.sh | end-to-end tests, pinned replay class | R5, R7, R8 and R10 commands | a third difference class appears | T2, T3 |
| T5 | worker | brainstorm-lock.md, to-plan.md, wayfinder.md, work-full.md, handoff.md, check-durable.md, skills/stages/README.md | skill texts on the new verbs | `bash scripts/ci/validate-skills.sh` | a text needs a verb that does not exist | T3 |
| T6 | lead | the 3a lead files, plus cli/docs/embedded/WORKFLOW.md and .monows/WORKFLOW.md (same bytes) | docs, mirror, rows | `cd cli && bun test`, run alone | none | T4, T5 |

- T2 and T3 run at once. T4 and T5 run at once.

**FACTS**
- **The lock is committed before phases exist.** Two block-less plans were added after the first block commit (24753c2d, 72cc0ad0). Refusing block-less plans therefore needs a block with no phases.
- **"No phases" means "done" today** in nextLine (verbs.ts:167), closeRefusals (guard.ts:609), verbClose (verbs.ts:579) and trailerPhase (trailer.ts:36). All four must change. Trailer rule: an `a` line gives `phase: <ask>`; a bare draft gives `phase: goal`.
- **Dead end today:** guard.ts:1510 refuses a block over a changed body, and :1519 says "fix the old plan by hand". Once block-less commits are refused, that fix cannot be committed. Fix: judge the new block against planMigration of the current body, and require old Validation and kept Log entries to survive (the append-only half, guard.ts:929-940).
- **Lane is immutable** (guard.ts:663), but a wayfinder map starts before its lane is known. Decision: lane may change while the plan has no phases and no contract.
- **Bytes:** verbs.ts:490 reads plans as latin1. The hash must use the same bytes in verbs and guard. Test it with a non-ASCII Goal.
- **An `a` line needs handling in** guard.ts:682 (regex `^([pv]): `) and merge.ts:20-60.

**PINS**
- Tests: guard.test.ts:481-621, :1350-1460, :1540-1545, :1629-1643, :1786; merge.test.ts:320; migrate.test.ts:130; verbs.test.ts:82, :412, :660; refusals.test.ts.
- Scripts: test-plan-guard.sh:282-292, :354, :458, :601-604; test-plan-merge.sh:253-310; bench-plan-latency.sh:54 (a corpus plan with no block); bench-plan.sh:217.
- Formal: TRIAGE.md for plan-guard, plan-migrate, plan-verbs, plan-merge; plan-invariants.tsv notes.
- Docs: CONTRACT.md:42, :73; WORKFLOW.md mirror; to-plan.md:31.
- brainstorm-lock.md step 9 claims the guard checks the Goal's shape. It does not today; R2 and R3 make it true for contract plans.

**RISKS**
- **Answers are declared, not proven.** An agent can type one under the owner's role, the deploy yes included, as with owner decision lines today (guard.ts:1279). The reviewer sees the line in the diff.
- **Older installed hooks refuse new-form plans** until the owner installs the release after 3b. This fails closed. No plan uses the new form before that.
- **A moved base can cost a second yes.** The ruleset does not require an up-to-date branch. If other files land between the yes and the merge, R11 refuses, and the owner is asked again.
- **`may-deploy` only helps where the deploy calls it.** A deploy script that skips it is not stopped.
- **Consumer repositories with block-less plans are refused** until migrate. The refusal must name the command.
- **Merging two Goal edits makes the hash stale**, so the merge commit needs a new confirmation.
- **CI judges this PR's own plan with the new code.** R9 covers it.
- **The no-block count was measured by hand:** 219 of the 408 commits add or edit a block-less plan. Define the class as "the head side has a plan that parses as absent", then pin the first run's count.
- **PR 5 changes models.json**, which guard.ts imports statically. That may create replay differences (unverified).
- **Conflicts:** PR 1 also edits CONTRACT.md and the tla-ts README; PRs 5 and 6 likely edit the same skill texts. Merge PR 1 first.

**OPEN**
1. When does the owner give the deploy yes? Recommend one visit before merge: deploy and accept, both naming the PR head commit. The yes covers the merge too; the agent then merges, deploys, checks the live version and closes the plan in a follow-up PR that holds only the plan. Without this, the merge becomes a second stop. During this rewrite agents still stop at an open PR. The types fit either answer, but R5 and R11 assume this one.
2. Must the guard demand a contract on every new plan? Recommend not in this PR. The lock skill always writes one; add the guard rule once the plans locked with 0.49.0 have closed.

**SIZE:** about 40 files, +950/−500 (estimate).

---

# TIME

Roughly 1 h for 3a and 1.5 h for 3b, in sequence. This is an estimate, not a measurement. Suite runs (215-308 s each) and about two review rounds per PR take most of it, not writing. Run at most two full suites at once: five at once took 387 s, over the 300 s limit. PRs 7 and 8 wait for 3b. PR 4 needs only its record format agreed.
