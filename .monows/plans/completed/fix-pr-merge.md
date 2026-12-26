---
zhrn-plan: 1
lane: high-risk
base: 3844527627198205095d00e06114dce5b8787149 rc=1
until: pr
roles: owner owner
phase: rule
a: goal 1 yes agent 3844527627198205095d00e06114dce5b8787149 d85ccf01b31d
p: rule 1 output,unit,integration,property	cd cli && bun test tests/unit/pr/may-merge.test.ts -t 'fix PR'	cd cli && bun --bun tests/formal/pr-may-merge/may-merge.fc.ts && grep -q 'fix' tests/formal/pr-may-merge/may-merge.props.ts	grep -q 'a fix PR' scripts/ci/test-autonomous-run.sh && bash scripts/ci/test-autonomous-run.sh --merge && bash scripts/ci/test-autonomous-run.sh --selftest	grep -q 'autonomous-run: a fix PR merges on two checks' scripts/ci/test-skill-scripts.sh && bash scripts/ci/test-skill-scripts.sh
v: rule 1 APPROVED full independent opus 14247ed3e05dea7626352cfc883b3b7012305e78 6d37a0d69283
close: a9812c4f1607d553a5005f974e3e7f41cc6e396b
---
# fix-pr-merge

## Goal
- outcome: a run that goes to a merge merges the PR of a fix it needed by itself, once an independent verdict and green CI stand on it, so the job does not wait for the owner there.
- success_signal: `zhrn pr may-merge --fix` prints the head with those two and refuses without either one, the playbook sends a fix PR through it, and no text still says that this PR waits for the owner.
- actors: the owner, who set the rule; the coordinator agent that merges; the verifier that judges the fix.
- authority: the owner, 2026-12-26: "Cho tự merge", to the question whether the PR of a related fix may merge itself when an independent reviewer approved it and CI is green. The three conditions for such a fix and the one yes before a deploy stand.
- assumptions:
  - the owner named two checks, so a fix PR needs no app verify and no formal check of its own; the job's own verdict covers the fix again after the base is brought in.
  - a run `until: verified` or `pr` merges nothing, the fix included.
  - where a merge to the base deploys by itself, merging the fix would deploy before the yes, so that PR stays with the owner.
- requirements:
  - R1: with `--fix`, a plan `until: merged` with a confirmed goal, every phase approved and one independent full verdict on the head is enough beside green CI; without the verdict or without green CI it is refused; without `--fix` nothing changes | acceptance: `cd cli && bun test tests/unit/pr/may-merge.test.ts -t 'fix PR'` | source: owner
  - R2: `--fix` is refused for a plan `until: live`, so a deploy never rests on the two checks alone | acceptance: `cd cli && bun --bun tests/formal/pr-may-merge/may-merge.fc.ts && grep -q 'fix' tests/formal/pr-may-merge/may-merge.props.ts` | source: owner, the yes before a deploy stands
  - R3: the playbook's own Merge block does this on a scratch PR, and each rule fails its check when broken | acceptance: `grep -q 'a fix PR' scripts/ci/test-autonomous-run.sh && bash scripts/ci/test-autonomous-run.sh --merge && bash scripts/ci/test-autonomous-run.sh --selftest` | source: owner
  - R4: the playbook states the rule, and nothing live says the opposite | acceptance: `grep -q 'autonomous-run: a fix PR merges on two checks' scripts/ci/test-skill-scripts.sh && bash scripts/ci/test-skill-scripts.sh` | source: owner
- non-goals:
  - NG1: changes in `cli/src/plan`; the PR for the seven gaps owns it.
  - NG2: a check that a PR really is a fix; `--fix` is declared, like the rest of the contract.

## Phases and Verification
- approach: one flag on the existing merge check. Rejected: a sentence that lets the agent ignore a refusal about proofs, because then no command says yes; also rejected: all four checks for a fix PR, because a fix outside the formal domains would always wait for the owner, which is what they asked to end.
- risks: an agent uses `--fix` on the job's own PR to skip the app verify → refused for `until: live`; for `until: merged` it shows in the Log and the PR only, and the playbook says so.
- recovery: revert the commits; no format or stored data changes.
- phase_slug: `rule`
  status: done
  - goal: R1, R2, R3, R4 | depends_on: none
  - surfaces: `cli/src/pr/**`, `cli/tests/**/pr*`, `cli/tests/replay/**`, `skills/poteto/playbooks/**`, `scripts/ci/test-autonomous-run.sh`, `scripts/ci/test-skill-scripts.sh`, the rows of `modules.md` and the tla-ts README for `may-merge.ts`, `.claude/skills/verify-zhrn/features/pr-state.md`, `CHANGELOG.md` | avoided: `cli/src/plan/**`, `cli/src/check/**`, `.monows/plans/completed/`
  - escalate_when: the change loosens the merge of a job's own PR.
  - tasks:
    - T1 the flag, its tests and the texts (owner: coordinator) — check: `bash scripts/ci/test-autonomous-run.sh --merge` — stop_if: a requirement needs `cli/src/plan`

## Log
- 2026-12-26T10:41:23Z — rule — decision — independent review of bf2f2fd6: APPROVED, 6 minor (texts and tests); fixed, so the new head is judged again
- 2026-12-26T10:48:04Z — rule — decision — second review, of 3b943f20: APPROVED, 5 minor; fixed, among them a run until merged on a base that deploys by itself; the last delta is judged again
- 2026-12-26T11:01:25Z — rule — decision — third review, of 14247ed3: APPROVED, 3 minor left open and listed in the PR
- 2026-12-26T11:01:25Z — rule — decision — absorb: guard scripts/ci/test-autonomous-run.sh --merge, scripts/ci/test-skill-scripts.sh and the pr-may-merge mutants

## Validation
- 2026-12-26 — phase `rule` — verdict: APPROVED — mode: full
  - the four proofs of the phase — exit 0 each, rerun by the reviewer at 14247ed3
  - `bun --bun tests/formal/pr-may-merge/may-merge_broken.fc.ts` — exit 10, 15 mutants caught
  - `bash scripts/ci/test-behaviour-list.sh` — exit 0
  - scope: on target
  - proof_classes: output,unit,integration,property
  - requirements: R1, R2, R3, R4 met
