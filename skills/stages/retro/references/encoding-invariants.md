# Encoding Invariants
Convert an accepted architecture, reliability, security, or quality rule into
repository-native validation. The repository remains the system of record; a
check enforces policy but does not create it.

Follow `.monows/WORKFLOW.md` and the host-resolved `handoff` skill's absorb rules before
editing. Do not invent product policy.
## Where A Rule Lives
A check sits on one of five rungs, ordered by how much of the input space a
pass covers. Invest in them in this order; a rule sits on the highest rung
that can hold it:

1. **Proof** — every input is covered by construction or by derivation. Example: the codebase shape (the plan state is one frontmatter block with one spelling, `cli/src/plan/block.ts`, so no second state store exists to drift) and the typecheck in `bash scripts/ci/test-zhrn-ts.sh`; a static check that reads its whole scope, such as `bash scripts/ci/validate-skills.sh`, sits here too.
2. **Model** — every state of a bounded model is explored. Example: `cli/tests/formal/plan-guard/repeat.tla` (`bash scripts/ci/test-formal-pilot.sh`, [local]); a TLA-ts model runs through `zhrn check formal`.
3. **Property** — a stated property holds over many generated inputs. Example: `cli/tests/formal/plan-guard/lane.fc.ts` (same script, [local]); a fast-check property runs through `zhrn check formal`.
4. **Example** — named cases pass. Example: `cli/tests/unit/plan/guard.test.ts`, the SELF-GRANT cases in `bash scripts/ci/test-guards.sh`, and the replayed goldens in `(cd cli && bun tests/replay/risk-history.ts)`, which replay `zhrn check risk` against real history.
5. **Judge** — a reviewer's verdict covers no input mechanically. Example: the `judge: independent` label with a `judge_model` from the `models.json` `judges` allowlist, or the owner's `a:` answer in a plan block; both are declared, not proven.

Agent text is no check: a reference, skill or `AGENTS.md` line an agent reads
sits on no rung. Example: the auto-merge rule under Unattended Shipping in
`AGENTS.md`, which no check enforces.

A rule climbs from text toward proof, never the reverse: once a rung enforces
it, the text only points at that check.
**Encode lessons in structure:** a rule that has arrived as advice twice
and still has no script enforcing it is a defect: encode it with the steps
below, or record why no rung can hold it.

The rungs say how much a pass covers. Enforcement reach in § 5 says where a
check runs (local, hook, CI, branch protection); declare both separately.
## 1. Establish Authority
Locate an accepted document or explicit owner decision that says what must be
true. Record its path and exact rule. Code organization, repeated patterns,
tests, tool defaults, and undocumented preferences are convention; they do not
authorize a new invariant.

Stop before editing when no accepted authority exists or when two materially
different boundaries fit the words.
## 2. Define The Boundary
Write the invariant before choosing a tool:

| Field | Required content |
| --- | --- |
| Authority | Accepted source and exact rule |
| Scope | Files, modules, configuration, or runtime objects covered |
| Allowed | At least one conforming example |
| Forbidden | The precise structure or behavior to reject |
| Exceptions | Only exceptions stated by the same authority |
| Diagnostic | Violating item, broken rule, authority pointer, and next action |

Keep adjacent preferences outside the check.
## 3. Reuse Native Validation
Find this repository's existing validation owner. Typical owners here:

- `bash scripts/ci/test-guards.sh` and `scripts/install-git-hooks.sh` (ZGUARD-CORE)
- `bash scripts/ci/test-zhrn-ts.sh`

Implement the smallest deterministic check on the highest rung that can cover
the whole accepted scope. Do not add a `zhrn` subcommand, a new linter, or a
parallel framework.

Failures must be actionable: violating item, broken rule, authority path, next
action. Avoid bare `validation failed`.
## 4. Prove Both Directions
- **Positive proof:** a known allowed case passes.
- **Negative proof:** a recoverable fixture or test mutation fails for the
  intended rule. Do not leave a violating product file in the tree.

A green suite with no exercised violation does not prove the guard can detect
recurrence.
## 5. Discover And Report Enforcement Reach
Reach says where a check runs and what can refuse a violation; it is separate
from the rung. Do not install hooks, choose a CI provider, or mutate branch
protection as part of encoding a rule unless the user separately authorizes
that.

| Reach | What can be claimed |
| --- | --- |
| Local validation | The owning command exists; state whether it was run and passed |
| Hook | A git hook runs the command as the action happens and can refuse it. Example: the pre-commit hook from `scripts/install-git-hooks.sh` runs `zhrn plan guard --staged` on every commit; it acts only where it is installed |
| CI | A checked-in workflow invokes the command, or none was found |
| Branch protection | Merge blocking verified externally, or unverified |

A green CI job is not proof of merge blocking. `AGENTS.md` labels each gate
command `[CI]` or `[local]` with this reach.
## Handback
1. accepted authority and encoded scope
2. validation owner and smallest check added
3. positive and negative proof with observed results
4. the rung, then local, hook, CI, and branch-protection reach separately
5. gaps, exceptions, and unverified external enforcement
