---
zhrn-plan: 1
lane: high-risk
base: 55d7033d0fc4642bd21fc968f91a9486cfeef838 rc=127
phase: pin
phase: cursor
after: cursor pin
phase: cap
after: cap cursor
phase: dry-run
after: dry-run cap
p: pin 1 output,unit,integration	bash scripts/ci/test-notice-pin.sh	bash scripts/ci/validate-skills.sh	bash scripts/ci/test-skill-scripts.sh
p: cursor 1 output,unit,integration	python3 -I scripts/ci/upstream-ledger.py --check .monows/research/poteto-distilled/upstream-cursor.md	git diff --quiet -- skills	bash scripts/ci/validate-skills.sh
p: cap 1 output,unit,integration	bash scripts/ci/validate-skills.sh	bash scripts/ci/test-skill-scripts.sh	python3 -I scripts/ci/upstream-ledger.py --check .monows/research/poteto-distilled/upstream-cursor.md
p: dry-run 1 output,unit,integration	python3 -I scripts/ci/upstream-intake.py --dry-run	bash scripts/ci/validate-skills.sh	bash scripts/ci/test-skill-scripts.sh
---
---
status: active
lane: high-risk
---
# Upstream intake: pin, ledger, cap, and a proposal that never runs itself

## Goal
- outcome: adopting anything from an upstream skill library becomes auditable and bounded — a pinned version with a per-file verdict, a committed ledger that makes a re-read cheap and a duplicate impossible, a length cap that keeps a skill from growing without a decision, and an intake script that prints a proposal and changes nothing on its own
- success_signal: (1) `skills/poteto/NOTICE.md` names the pinned upstream commit for every adapted file, including the license and copyright line, and `bash scripts/ci/test-notice-pin.sh` fails when a NOTICE row cites a commit that is absent from the tracked tree or when an adapted file has no row; (2) `python3 -I scripts/ci/upstream-ledger.py --check .monows/research/poteto-distilled/upstream-cursor.md` refuses a duplicate commit row and a row with no verdict; (3) `bash scripts/ci/validate-skills.sh` fails a `SKILL.md` above the owner's cap and warns above the soft cap; (4) `python3 -I scripts/ci/upstream-intake.py --dry-run` prints a proposal and leaves `git status --porcelain` empty; (5) `bash scripts/ci/validate-skills.sh && bash scripts/ci/test-skill-scripts.sh` pass on the final tree
- actors: the owner (sets the cap and accepts a port); the agent reading upstream; the next maintainer who has to decide whether a pinned skill drifted
- authority: `skills/poteto/NOTICE.md` as shipped at `cli/v0.46.3` (pin 0.15.51, verdict table, names-that-differ table); `.monows/research/poteto-distilled/analysis.md` §1.4 and §5.3; `.monows/PROJECT.md` non-goal on parallel control-plane state; `DeaglePC/poteto-distilled` `references/evolution-protocol.md` lines 9-22 (a cursor, read as a proposal); owner brief 2026-12-17 (P2 upstream)
- requirements:
  - R1: every NOTICE row that says a file is adapted names the upstream commit, the version, the license and the copyright holder, and `test-notice-pin.sh` refuses an adapted file with no row | acceptance: `bash scripts/ci/test-notice-pin.sh` | source: Q1
  - R2: the ledger `.monows/research/poteto-distilled/upstream-cursor.md` is committed markdown with one row per upstream commit read: sha, date, what changed, verdict `adopt` / `adapt` / `reject` and a reason; `upstream-ledger.py --check` refuses a duplicate sha and a row without a verdict | acceptance: `python3 -I scripts/ci/upstream-ledger.py --check .monows/research/poteto-distilled/upstream-cursor.md` | source: Q2
  - R3: the ledger is a document, not state: no JSON cursor, no `.zhrn/` file, nothing machine-written — a row is added by the same commit that changes a skill | acceptance: `! git grep -l 'evolution-state.json' -- .monows skills cli` | source: Q2, PROJECT.md
  - R4: `validate-skills.sh` gains a rendered-line soft cap and hard cap for `SKILL.md` files, with the numbers taken from the owner and recorded in `NOTICE.md` or the script's header; a skill above the hard cap fails, above the soft cap warns | acceptance: `bash scripts/ci/validate-skills.sh` | source: Q3
  - R5: `scripts/ci/upstream-intake.py --dry-run` reads the pin, prints which tracked files differ from upstream and the verdict each would need, exits 0, and writes nothing; it never edits `NOTICE.md` and never runs from CI | acceptance: `python3 -I scripts/ci/upstream-intake.py --dry-run && git status --porcelain` | source: Q4
  - R6: the same script with `--apply` is refused outright: the text says a port is a planned change, applied by an agent under a plan, reviewed like any other diff | acceptance: `python3 -I scripts/ci/upstream-intake.py --apply; test $? -ne 0` | source: Q4
  - R7: rollback is documented where the intake runs: the previous pin stays in the ledger, and a port is reverted with `git revert` of the port commit alone, never by re-reading upstream | acceptance: `grep -qi 'revert' .monows/research/poteto-distilled/upstream-cursor.md` | source: Q5
  - R8: a duplicate is impossible in practice: before reading upstream, the agent greps the ledger for the sha and stops with the earlier verdict when it is there | acceptance: `grep -qi 'grep' .monows/research/poteto-distilled/README.md` | source: Q2
- non-goals:
  - NG1: no automatic upstream fetch, no routine, no CI job that reads the network; the intake is run by a person or an agent on purpose
  - NG2: no second source of truth for the pin; `NOTICE.md` stays the pin and the ledger stays the history
  - NG3: no re-port of what `NOTICE.md` rejected (cross-vendor judge seats, Opus-first routing, the eval playbook) unless the owner reverses that row first
  - NG4: no change to `cli/src/**`; the intake is a script under `scripts/ci/`
  - NG5: no license change and no relicensing: MIT in, MIT out, copyright line preserved

## Map
- Q1: Is a per-file license row needed when every upstream file is MIT? | type: grill | by: brief | blocked_by: none | status: decided → yes: MIT still requires the copyright notice to travel, and this repository already appends a copyright line in `NOTICE.md` for some rows but not all | evidence: skills/poteto/NOTICE.md; LICENSE
- Q2: Cursor file or committed ledger? | type: grill | by: brief | blocked_by: none | status: decided → committed markdown ledger: PROJECT.md forbids parallel control-plane state, and a ledger row is reviewable in the same diff as the port | evidence: .monows/PROJECT.md; analysis.md §5.3
- Q3: What are the two length caps? | type: grill | by: HITL | blocked_by: none | status: decided → soft cap 100 and hard cap 160 rendered lines | evidence: user 2026-12-18
- Q4: Does the intake script fetch upstream at all? | type: grill | by: brief | blocked_by: none | status: decided → it may read upstream only when a person runs it with network, and it never writes; `--dry-run` is the only mode that exists | evidence: owner brief 2026-12-17 ("review/rollback không tự chạy")
- Q5: How does a bad port get undone? | type: grill | by: brief | blocked_by: none | status: decided → `git revert` of the port commit, with the ledger keeping both rows so the next reader sees why it went | evidence: PROJECT.md non-goal on fabricated history
- Q6: Do the new scripts live in `scripts/ci/` if CI does not run them? | type: grill | by: HITL | blocked_by: none | status: decided → under `scripts/ci/`, as the proofs already name | evidence: user 2026-12-18

## Phases and Verification
- approach: four phases. `pin` makes the existing NOTICE auditable with a script that fails on a missing row. `cursor` adds the committed ledger and its checker. `cap` adds the two length caps to the existing skill validator. `dry-run` adds the intake script that prints and refuses to apply. Rejected: extending `NOTICE.md` into the ledger (one file would carry a pin and an unbounded history) and putting the intake in CI (NG1).
- constraints: branch `docs/poteto-distilled-plans` off `55d7033d`; `scripts/ci/**` and `skills/poteto/**` are always-review paths; scripts are `python3 -I` or POSIX shell with no dependency; nothing reads the network without an explicit flag; `NOTICE.md` rows are appended, never rewritten
- risks: a per-file license row for 40 upstream files would be noise → R1 covers files whose text we ship, not every file read; the ledger may drift from NOTICE → the pin lives in NOTICE and the ledger cites it, and a ledger row without a NOTICE counterpart is refused by the checker; a cap may fail a skill mid-port → the soft cap warns first and the hard cap is the owner's number
- recovery: `git revert` the phase; new scripts are additive; `NOTICE.md` edits are appended rows, so a revert is clean
- seams: `scripts/ci/validate-skills.sh` (existing walk over every tracked SKILL.md), `scripts/ci/test-skill-scripts.sh` (existing pattern), `skills/poteto/NOTICE.md` tables, `.monows/research/poteto-distilled/` (new directory, documents only)
- phase_slug: `pin`
  status: in-progress
  - goal: R1 | depends_on: none
  - surfaces: `skills/poteto/NOTICE.md`, `scripts/ci/test-notice-pin.sh` (new) | avoided: any upstream file content, `skills/poteto/playbooks/**`
  - escalate_when: an adapted file cannot name a commit because it was written from a talk rather than a file — that row must then say so instead of citing a sha
  - wave 1:
    - T1 rows: complete the NOTICE rows that name a file but omit the commit, version or copyright (owner: worker, writes `skills/poteto/NOTICE.md` only) — output: every adapted file has a full row — check: `bash scripts/ci/test-notice-pin.sh` — stop_if: a row cannot be completed without re-reading upstream, which needs Q4's flag
    - T2 checker: `test-notice-pin.sh` reads the rows, lists tracked files under `skills/`, and fails on an adapted file with no row or a row citing a commit absent from the tree (owner: engineer, writes that script only) — output: pass on the shipped NOTICE, fail on a fixture that drops a row — check: `bash scripts/ci/test-notice-pin.sh` — stop_if: the NOTICE table shape changes in the same PR
  - phase check: `bash scripts/ci/test-notice-pin.sh && bash scripts/ci/validate-skills.sh`
- phase_slug: `cursor`
  status: planned
  - goal: R2, R3, R7, R8 | depends_on: pin
  - surfaces: `.monows/research/poteto-distilled/{upstream-cursor.md,README.md}`, `scripts/ci/upstream-ledger.py` (new) | avoided: `NOTICE.md`, `cli/**`
  - escalate_when: the ledger's first rows cannot be filled from the commits `NOTICE.md` already cites
  - wave 1:
    - T3 ledger: seed the ledger from the commits already recorded in `NOTICE.md`, one row each, with the verdict that row already decided (owner: worker, writes `upstream-cursor.md` only) — output: rows that match NOTICE one for one — check: `python3 -I scripts/ci/upstream-ledger.py --check .monows/research/poteto-distilled/upstream-cursor.md` — stop_if: a NOTICE row mixes two commits, which must then be split in the ledger, not in NOTICE
    - T4 checker and read order: `upstream-ledger.py --check` (duplicate sha, missing verdict, malformed date) and the README paragraph that says grep the sha before reading upstream and revert a port with `git revert` (owner: engineer, writes `scripts/ci/upstream-ledger.py` and the README only) — output: the checker refuses a planted duplicate — check: `python3 -I scripts/ci/upstream-ledger.py --check .monows/research/poteto-distilled/upstream-cursor.md && grep -qi 'grep' .monows/research/poteto-distilled/README.md` — stop_if: the checker needs YAML parsing
  - phase check: `python3 -I scripts/ci/upstream-ledger.py --check .monows/research/poteto-distilled/upstream-cursor.md && git diff --quiet -- skills`
- phase_slug: `cap`
  status: planned
  - goal: R4 | depends_on: cursor
  - surfaces: `scripts/ci/validate-skills.sh`, `scripts/ci/fixtures/**` (two fixtures: one over the soft cap, one over the hard cap) | avoided: any existing SKILL.md unless one already exceeds the soft cap, which is then named in the PR
  - escalate_when: Q3 is open, since both numbers are the owner's
  - wave 1:
    - T5 caps: a rendered-line count per SKILL.md, warn above the soft cap and fail above the hard cap, with the numbers in the script header (owner: engineer, writes `validate-skills.sh` and two fixtures only) — output: two fixtures behave as specified, the tree still passes — check: `bash scripts/ci/validate-skills.sh` — stop_if: Q3 open
  - phase check: `bash scripts/ci/validate-skills.sh && bash scripts/ci/test-skill-scripts.sh`
- phase_slug: `dry-run`
  status: planned
  - goal: R5, R6 | depends_on: cap
  - surfaces: `scripts/ci/upstream-intake.py` (new), `.monows/research/poteto-distilled/README.md` | avoided: `NOTICE.md`, `skills/**`, CI workflows
  - escalate_when: Q6 is open, since the script's home is the owner's call
  - wave 1:
    - T6 intake: `--dry-run` reads the pin from NOTICE, lists tracked files that differ from the pinned upstream, prints the verdict each would need, exits 0 and writes nothing; `--apply` is refused with the sentence that a port is a planned change (owner: engineer, writes the script and the README only) — output: a proposal and a clean `git status` — check: `python3 -I scripts/ci/upstream-intake.py --dry-run && git status --porcelain` — stop_if: Q6 open
    - T7 refusal and rollback text: the `--apply` refusal message, and the README paragraph naming `git revert` and the previous pin (owner: worker, writes the README only) — output: two paragraphs — check: `grep -qi 'revert' .monows/research/poteto-distilled/upstream-cursor.md` — stop_if: a refusal message would need a flag change to a CI job
  - phase check: `python3 -I scripts/ci/upstream-intake.py --dry-run && bash scripts/ci/validate-skills.sh && bash scripts/ci/test-skill-scripts.sh`

## Log
- 2026-12-18T02:35:15Z — pin — start — wave 2026-12-18: one engineer (opus) per plan in its own worktree, branch wave/upstream, stuck-after 90 minutes
- 2026-12-18T02:40:15Z — pin — decision — lead re-brief after BLOCKED (spec), choices that can be undone: (1) the michael-denyer/pstack-claude row cites MIT, Copyright (c) 2026 Lauren Tan and Michael Denyer, commit 903e738, version 0.9.101, read by the lead from the public LICENSE and commit on 2026-12-18; (2) test-notice-pin.sh reads "commit absent from the tracked tree" as: each path a row names is tracked, and each adapted file has a row whose commit field is a sha or the words "not recorded"; (3) R3 is checked with the pathspec :!.monows/plans because the plan quotes the string; (4) the ledger keeps one row per upstream sha, and a sha with mixed NOTICE verdicts is adapt with the rejected part named in the reason; the date column is the date read

## Validation

## Current State and Next Action
- active_phase: pin
- lifecycle_status: in-progress
- blockers: none
- open_items: whether the ledger seeds from `NOTICE.md` rows that predate the 0.15.51 pin
- exact_next_action: work full phase pin
