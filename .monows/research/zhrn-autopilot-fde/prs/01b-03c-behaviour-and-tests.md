# PRs 1b and 3c: behaviour-list, test-cleanup

> Written by the lead on 2026-12-22 against `2eeffd6c`, after the owner asked for less code with the same behaviour. No test ran for this file. `to-plan` settles the tasks and owners. Files marked (new) do not exist yet.

Both are `lane: high-risk` (they touch `scripts/ci/**`) and need an independent judge.

---

## PR 1b

SLUG: behaviour-list | outcome: the behaviours the rewrite must keep are listed and checked by one command, and every module has a verdict | success_signal: the command passes on today's code and fails on a broken copy

It starts after the owner has released and installed the version with PRs 1 and 4a. That release is the baseline: call its commit `<release>`.

**The list has four parts**

| Part | State today |
|---|---|
| The 55 plan rules | `scripts/ci/plan-invariants.tsv` and `test-plan-invariants.sh` |
| Replay of past plan commits: 408 up to 0.49.0, 410 up to `2eeffd6c` | missing; the design is in [03-core.md](03-core.md), "Replay" |
| The 30 risk goldens | `cli/tests/replay/risk-history.ts` |
| Output and exit code of each command | missing as one set; unit tests cover parts |

REQUIREMENTS
- R1: the replay gives the same answers as `<release>` on every past plan commit, and catches a broken rule. | acceptance: `cd cli && bun tests/replay/plan-history.ts && bun tests/replay/plan-history.ts --self-test` (new)
- R2: every `zhrn` command has recorded cases for a success, a refusal and a usage error, where it can give one. A command without a case fails. | acceptance: `cd cli && bun tests/replay/commands.ts` (new)
- R3: R2's check catches a changed message and a changed exit code in a scratch copy. | acceptance: `cd cli && bun tests/replay/commands.ts --self-test`
- R4: every file in `cli/src` and `scripts` has one row in `modules.md` (new, beside `plan.md`): the behaviours it keeps, the check that proves each, and a verdict of keep, delete or rewrite. A file without a row, or a row without a check, fails. | acceptance: `bash scripts/ci/test-behaviour-list.sh` (new)
- R5: a diff that changes both `cli/src` and a recorded answer is refused. The one way through is a new line in the list of allowed differences, with its reason. | acceptance: `bash scripts/ci/test-behaviour-list.sh --frozen-selftest`, which tries both an allowed and a refused diff
- R6 (only on the owner's yes to the ceiling): `cli/src` over 11,094 lines fails, unless the overrun is listed with its reason and the PR that pays it back. | acceptance: `bash scripts/ci/test-behaviour-list.sh --size-selftest`, which tries a tree under the ceiling, one over it, and one over it with a listed reason

NON-GOALS: changing any behaviour; deleting or rewriting a module; setting the target size before `modules.md` is complete.

FACTS
- Both binaries answered the same on all 408 commits, in 11 s without proofs, six at a time. That run was made by hand; the script is still to write.
- 219 of the 408 commits add or edit a plan without a block.
- The risk replay needs full history, so CI's shallow checkout can't run it. The plan replay can run in job `plan-guard-range`, which has full history.

RISKS
- R5 can't tell whether a PR that adds an allowed difference also restructures code. The reviewer judges that.
- A behaviour nobody lists can still be lost. `modules.md` is where the reviewer looks for one.

AFTER IT
- Plan modules marked "rewrite" are rewritten in 3a and 3b. Any other module marked "rewrite" gets its own PR after 3c, and must pass this list unchanged.
- The owner sees the target size of `cli/src` with this PR.

---

## PR 3c

SLUG: test-cleanup | outcome: tests and scripts that only repeat others are gone, and nothing that was caught before gets through | success_signal: every planted break caught before the cleanup is caught after it

REQUIREMENTS
- R1: a script plants one break at a time in a scratch copy and records which unit tests and shell suites fail. | acceptance: `bash scripts/ci/measure-tests.sh --self-test` (new)
- R2: every deleted test names the test that still catches the same breaks. | acceptance: `bash scripts/ci/measure-tests.sh --covered`
- R3: the list from 1b is unchanged and passes. | acceptance: `bash scripts/ci/test-behaviour-list.sh`
- R4: CI runs `knip`, `shellcheck` and `actionlint`, each at a pinned version. | acceptance: `bash scripts/ci/test-lint-tools.sh` (new), which passes on the clean tree and fails on one planted problem per tool

TASKS
- Measure once beside PRs 1 and 4a. It is read-only, and shows what a run costs and where the overlap is.
- Read the licences of the three tools before adding them. Review each `knip` hit before deleting anything: it reported 32 unused exports and 12 unused types, some of them wrong.
- Measure again after 3b, because 3a and 3b change the code. Delete only on this second result.

NON-GOALS: changing product code; deleting a check on the list from 1b.

FACTS
- Tests are larger than the code: 21,778 lines in `cli/tests` (5,072 of them fixtures) against 12,271 in `cli/src`. `scripts` has 9,151.
- 13 of the 55 plan rules rest on `test-plan-guard.sh` or `test-guards.sh`. Those cases stay, or their rule moves to another test first.
- How far the shell suites and the unit tests overlap has never been measured.

RISKS
- A planted break only shows what was planted. A test that catches no planted break is a candidate for review, not proof that it is useless.
- One break at a time over the full suite is slow: the suite alone takes 215 s. Run only the tests that load the broken module, and the full set for a sample.
