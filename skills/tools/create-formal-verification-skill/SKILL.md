---
name: create-formal-verification-skill
description: "Bind one code area to checks that pass on the real code and fail on a broken copy, or audit them. Use for \"add formal checks\", \"prove this module\", or \"are the formal checks still right\"."
argument-hint: "[create | maintain] [domain]"
metadata:
  version: "0.1.0"
---

# Create Formal Verification Skill

A domain is one code area whose promises are checked by a machine on every change. This skill sets one up in any repository, in any language.

## Outcome Contract
- Outcome: one domain has checks on its real code, a `verify-<domain>` skill that explains them, a rule file that points to them, and a policy entry that `zstack-cli` enforces.
- Done when: every check passes on the real code, each broken variant is refused, a scratch copy of the repository with one promise broken fails the pass check, and the three records name the same globs and commands.
- Evidence: each command with its exit code and time, and the failing property or trace of each broken variant.
- Authorization: nothing is written in the repository before the owner's OK for that repository. After it: only the four outputs, committed on a branch, never on the default branch. No push, no PR.

## Modes
| Mode | When | Read |
|---|---|---|
| `create` (default) | the area has no entry in `.monows/proof-policy.json` | [references/create.md](references/create.md) |
| `maintain` | the area has an entry; "audit", "still right" | [references/maintain.md](references/maintain.md) |

Several domains in `maintain` → take the one named, else ask which.

## Output
```text
<checks dir>/                         property tests, models, one broken variant of each
.claude/skills/verify-<domain>/       SKILL.md: scope, commands, what is proven, limits
.claude/rules/<domain>.md             paths: list and the commands
.monows/proof-policy.json             one entry in domains
```
`<checks dir>` is where the repository keeps its tests. The result is a formal verify skill: it has no Launch section, and it never stands in for the skill that drives the app.

## Rules
- **Property tests first.** They run the real code. Every domain has at least one.
- **A model only for state, order, retry or concurrency.** Anything else gets property tests alone. Beside each model there is a property test on the real code for the same promise, since a model does not read the code: a hand-written one names its sources and their digest, and is stale once they change.
- **One checker for models:** TLA-ts at an exact version, `tla@0.0.23`, fetched and run from a temp directory, so it never enters the repository's dependencies. In a TypeScript repository it checks the code itself; in any other, a `.tla` file with its `.cfg`.
- **A broken variant for each check.** It changes one thing the property protects, and the checker must report a violation. A crash or a parse error is not a violation.
- **Read the licence first.** Before the first use of a property-test library or of TLA-ts in a repository, read its licence and give the owner the clauses that limit use. TLA-ts adds a clause to MIT on machine-learning use and hosted sale.
- **Never weaken a property to get a pass.** No smaller range, fewer runs or dropped case without the owner's decision.

## Judgment calls
- The promise is in no spec, test, doc or owner's word: ask. A property read off the code proves only that the code does what it does.
- A check finds a real bug: stop, report the smallest failing input, and leave the fix to its own change.
- Nothing in the area has a promise worth a check: say so and write nothing.

Defer to: `create-verification-skill` (the skill that launches and drives the app), `check` (when a gate asks for these commands), `hunt` (a bug a check found), `git` (the commit).
