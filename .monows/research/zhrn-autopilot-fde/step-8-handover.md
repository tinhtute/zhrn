# Step 8, `checks-in-step`: design and handover

Written 2026-12-26 on `master` at `fff3bae6` (#485 in, #486 still a draft). No product code is written yet. The spec is `prs/04-08.md` § PR 8 on `feat/full-rewrite` (#448); this file only says what changed since, and what was decided. Take it as claims to check. Remove it, or turn it into the plan, when the work starts.

## What the step is worth now

- CI already runs all three domains on every PR: job `formal-domain`. That job is **not** a required check, so a red one does not block a merge. `plan-guard-range` is required.
- So the step makes a failing check block, and brings the rule to other repositories through `zhrn plan guard --range`, whose managed workflow already calls it.

## Does it need 3c first?

No. Step 8 depends on 3a, 3b and 4b, all on `master`.

| File | Step 8 | #486 | 3c |
|---|---|---|---|
| `cli/src/plan/guard.ts` | `guardDiff`, `policyRefusal` | two hints in `contractRefusals` and an import; no shared lines | no (3c changes no product code) |
| `scripts/ci/test-plan-guard.sh` | policy and `--range` cases | one line in `contract_cases` | may delete cases: agree first |
| `cli/tests/unit/plan/{guard,policy}.test.ts` | cases that expect the plan-bound demand | no | may delete cases: agree first |
| `.github/workflows/cli-ci.yml` | at most the comments and one step | no | adds knip, shellcheck, actionlint |
| `modules.md`, `CHANGELOG.md`, tla-ts `README.md` | rows, last | rows | rows |

The 3c column is read from its spec; it has no plan or branch yet. `cli/src/check/formal.ts`, `cli/src/plan/policy.ts` and the new tests `covered.test.ts` and `synced.test.ts` are free now.

## Steps 6, 5 and 2 beside it

Read from the specs, not from code.
- **6** can run beside 8: it writes `skills/reason/ambition`, `brainstorm.md`, `think/SKILL.md` and `cli/tests/formal/intake-sample`. Only the changelog is shared.
- **5** can run beside 8 if one lead edits `check.md` and the changelog: it writes `verbs.ts`, not `guard.ts`. With 6 it shares `test-skill-scripts.sh` and `NOTICE.md`.
- **2** runs alone: it moves 31 files that 5 and 6 edit, among them `skills/poteto` and `skills/reason/ambition`.

## Decisions for the plan

1. **Guard.** In `guardDiff`, before the early return for a diff without a plan. Domains: any whose globs match a changed path in the base or the head policy, or whose entry changed. Commands: the head's. A domain the head no longer has runs nothing; `policyWeakening` already asks the owner for that.
2. **`--range`** runs each command once, prints domain, command, exit code, seconds and commit, and shares the result with a plan proof that is the same command. All of them together stop at 300 s with a refusal: `runProof` needs a time limit argument. A head policy that does not parse refuses.
3. **It refuses** when `HEAD` does not contain the range head, or a covered file has uncommitted changes.
4. **`--staged`** runs nothing and names the domain and command. **`--no-proofs`** says that they were not rerun.
5. **`policyRefusal`** keeps the class demand and drops the demand for the exact commands. It has to: the policy is read at the base, so a plan would have to hold the command with the old digest. `zhrn pr may-merge` reads classes only and needs no change.
6. **Stale models.** `zhrn check formal --source <path>` (repeatable) with `--synced <sha256>`; one without the other is a usage error. Digest: `sha256sum <paths> | sha256sum`, so a person can compute it. On a mismatch the checker does not run: spec error, exit 40, printing the current digest.
7. **`policyLosses`** ignores the digest after `--synced`, and only in the options before ` -- `. Any other edit of a command still needs the owner's line.
8. **The installer domain has one hand model,** `transaction-plan/lock.tlats`, of `cli/src/transaction/plan.ts`. Add its check as a **third** command with `--source` and `--synced`. Editing the first command would count as a loss and need the owner's decision line; adding one does not. The policy, `verify-installer` and `.claude/rules/installer.md` must stay equal (`test-formal-domain.sh --record`).

## Traps

- `cli/src` has no spare line: 11,944 of 11,944 allowed at `38445276`. New lines need a row under Size overruns in `modules.md`, naming what pays them back.
- `policy.ts` holds the option parser for `check formal`, not `guard.ts` as the spec says.
- `cli-ci.yml` already lists the policy, the skills and the rule files in its push filter. The spec's pin is done.
- `plan-history.ts` compares the guard's text on commits up to `c06c0470`, before the policy file existed, so a new `--no-proofs` line should not show there. Check it.
- Texts that promise the exact-commands demand: the three `.claude/rules/*.md`, the `verify-*` skills, `check.md`, `check-validation.md`, the row of `guard.ts` in `modules.md`, and `adr-proof-classes.md`, which needs a dated note.

## Time

One run each. "This box" is a 4-core Linux container; CI is the whole `formal-domain` job, which also runs the broken copies.

| Domain | Both checks, this box | CI job, PRs 482 to 486 |
|---|---|---|
| installer | 33 s | 56 to 78 s |
| risk | 173 s | 49 to 65 s |
| run-flow | 64 s | 157 to 265 s |

A change to `cli/tests/formal/_lib/**` or `test-formal-pilot.sh` matches all three: 270 s here, close to the 300 s limit. Measure `plan-guard-range` before and after on the PR; it took 29 to 146 s on those PRs.

## Open, for the owner

- **`stale-gate`:** code changed after the last gate can still be deployed once both people approve it. `run-flow/TRIAGE.md`, `run-contract` and #486 leave it to step 8, but none of the requirements R1 to R6 covers it. Add a requirement, or give it its own PR.
- **Other hand models:** `plan-guard/repeat.tla`, and the steps of `run-flow/flow.tlats`. R6 names the installer only. A digest on `verbs.ts` would have to be renewed in nearly every plan PR.
