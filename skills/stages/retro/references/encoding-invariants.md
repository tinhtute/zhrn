# Encoding Invariants
Convert an accepted architecture, reliability, security, or quality rule into
repository-native validation. The repository remains the system of record; a
check enforces policy but does not create it.

Follow `.monows/WORKFLOW.md` and the host-resolved `handoff` skill's absorb rules before
editing. Do not invent product policy.
## Where A Rule Lives
A rule is encoded in one of seven layers. Invest in them in this order; a rule
sits in the earliest layer that can hold it, and agent text comes last:

1. **Codebase shape** — the structure leaves no place for the wrong thing. Example: the plan state is one frontmatter block with one spelling (`cli/src/plan/block.ts`), so no second state store exists to drift.
2. **Static analysis** — a check reads the source without running it. Example: the typecheck in `bash scripts/ci/test-zhrn-ts.sh` and the frontmatter check in `bash scripts/ci/validate-skills.sh`.
3. **Tests** — a fixture fails when the rule breaks. Example: `cli/tests/unit/plan/guard.test.ts` and the SELF-GRANT cases in `bash scripts/ci/test-guards.sh`.
4. **Formal methods** — a model or proof covers every input. Example: none yet.
5. **Runtime harness** — the environment refuses the action as it happens. Example: the pre-commit hook from `scripts/install-git-hooks.sh` runs `zhrn plan guard --staged` on every commit.
6. **Feedback loop** — observed outcomes are replayed against the rule. Example: `(cd cli && bun tests/replay/risk-history.ts)` replays `zhrn check risk` against real-history goldens.
7. **Agent text** — a reference, skill or `AGENTS.md` line an agent reads. Example: the auto-merge rule under Unattended Shipping in `AGENTS.md`, which no check enforces.

A rule climbs from text toward code, never the reverse: once a layer above
text enforces it, the text only points at that check. A rule that has arrived
as advice twice and still has no script enforcing it is a defect: encode it
with the steps below, or record why no layer above text can hold it.

These layers say where a rule lives. The enforcement levels in § 5 say how far
a check reaches (local, hook, CI, branch protection); declare both separately.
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

Implement the smallest deterministic check at the lowest layer that can inspect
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
## 5. Discover And Report Enforcement
Do not install hooks, choose a CI provider, or mutate branch protection as part
of encoding a rule unless the user separately authorizes that.

| Level | What can be claimed |
| --- | --- |
| Local validation | The owning command exists; state whether it was run and passed |
| Optional hook | A convenience entrypoint may run the command |
| CI | A checked-in workflow invokes the command, or none was found |
| Branch protection | Merge blocking verified externally, or unverified |

A green CI job is not proof of merge blocking.
## Handback
1. accepted authority and encoded scope
2. validation owner and smallest check added
3. positive and negative proof with observed results
4. local, hook, CI, and branch-protection levels separately
5. gaps, exceptions, and unverified external enforcement
