# Handoff prompt: land the four `distilled-*` plans

Paste this file's content into a fresh agent session in this repository. It is written so that the session needs nothing from the conversation that produced it.

## What you are picking up

- Repository: `https://github.com/tinhtute/zhrn` (this checkout).
- Branch: `docs/poteto-distilled-plans`, cut from `master` at `cli/v0.46.3` = `55d7033d0fc4642bd21fc968f91a9486cfeef838`.
- Get it: `git fetch origin && git switch docs/poteto-distilled-plans && git log -1 --format='%H %s'` and confirm the SHA is `55d7033d…` or a later commit on that branch.
- Read first, in this order: `AGENTS.md` (gates and the optional hook), `.monows/WORKFLOW.md`, `.monows/PROJECT.md` (non-goals), then the report at `.monows/research/poteto-distilled/analysis.md`.

Subject of the study: [DeaglePC/poteto-distilled](https://github.com/DeaglePC/poteto-distilled), pinned at `c8c88e2cb6ac60fd285bb1e10845589f84a3e302` (single commit, 2026-12-17, MIT). Its upstream claim is `cursor/plugins` `pstack/plugin.json` version 0.15.51, MIT, Lauren Tan — and this repository's own pin and verdict table live in `skills/poteto/NOTICE.md`. The report says which parts of the distilled skill are genuinely pstack text and which are not; do not repeat its provenance claims without reading §1.

## The four plans, in order

All four are already active with a machine block, created by `zhrn plan new` — do not write a block by hand and do not `migrate` them. Use `--plan <slug>`, since more than one plan is active.

| Order | Plan | Lane | First phase | Scope |
|---|---|---|---|---|
| 1 | `distilled-eval` | normal | `prereg` | a paired blind eval of the distilled prompt mode: neutral tasks, a leak detector with a planted fixture, an independent judge on another vendor family, `inconclusive` allowed, minutes and tokens per arm, hillclimb discipline |
| 2 | `distilled-briefs` | high-risk | `a-brief` | the five-element brief card with a diagnosis table, and three written-evidence shapes (PR body, release note, handoff) with a pointer per claim |
| 3 | `distilled-trust` | high-risk | `layers` | the seven encoding layers in investment order, a five-level trust ladder with degradation triggers, TRM brief depth, no self-granted lane or path list, the feature-map citation in an exercise |
| 4 | `distilled-upstream` | high-risk | `pin` | a per-file licence and commit row in NOTICE, a committed upstream ledger with a duplicate check, a `SKILL.md` length cap, and an intake script whose only shipped mode prints |

Start with the eval, and only start it after the owner answers its open question about budget. The other three plans can begin independently; `distilled-trust` phase `caps` and `distilled-upstream` phases `cap` and `dry-run` are blocked on owner numbers.

## Commands to begin

```bash
zhrn plan status --plan distilled-eval
zhrn plan next   --plan distilled-eval
```

`next` prints the exact gate command for the current phase. The pattern for every phase is: `work full phase <name>` per `skills/stages/work/`, then the phase's `phase check:` command, then `zhrn plan gate <name> …` with the mode and judge the lane demands — `full` plus `independent` for the three high-risk plans, `gate` plus `same-session` for `distilled-eval`.

The `zhrn` on `PATH` when these blocks were written was 0.46.2, one patch behind the tag. The block format is `zhrn-plan: 1`, so either binary reads them; if `zhrn` is missing, build the dev binary per `AGENTS.md` § Exercise and use that path.

## What is already checked, and what is not

Checked, at the time of writing:

- all four blocks parse, and `zhrn plan status` and `zhrn plan next` return the phases listed above with `v0` (no gate yet);
- every phase's proof set was executed once by `zhrn plan new`, which is why each plan records `base: 55d7033d… rc=<n>` with a non-zero `n`: at the base commit the proofs fail, by design, because the work they check does not exist yet. A green gate later means the rc went from non-zero to 0;
- the report's numbers come from the pinned trees, not from memory.

Not checked, and not claimed:

- no phase has been worked, gated or validated: `## Log` and `## Validation` in all four plans are empty on purpose;
- none of the scripts a plan names exists yet (`scripts/ci/test-brief-card.sh`, `test-writing-rules.sh`, `test-notice-pin.sh`, `upstream-ledger.py`, `upstream-intake.py`, `evals/distilled-blind/**`);
- the eval has no result; nothing here says the distilled skill helps;
- the hook that re-executes proofs is **not** installed by default. Until someone runs `bash scripts/install-git-hooks.sh --force`, the always-on gate is CI, so quote CI when a guarantee must hold for every clone.

## Permissions for the next session

This handoff grants no permissions. Confirm the current owner request before implementation. Start with read-only inspection. Only edit, run paid evaluations, commit or push within the scope explicitly authorized for that session.

Not allowed without the owner saying so in the conversation:

- do not widen or narrow `AGENTS.md` path lists, change `models.json`, or move a plan's `lane:` — that is the self-grant rule `distilled-trust` R6 exists to enforce;
- do not run paid model calls for the eval beyond the budget the owner states in the eval's prereg;
- do not push to `master`, merge, tag or release; `git` in this repository is per the owner's ask;
- do not edit a phase or task definition in an active plan: after `to-plan`, definitions are immutable, and only lifecycle `status:` and `## Log` move;
- do not write a plan block by hand, and do not run `zhrn plan migrate` on these four.

## Questions the owner still has to answer

These are the `status: open` rows in each plan's `## Map`; a phase that needs one must stop and ask rather than pick a number:

1. `distilled-eval` Q5 — is roughly 2-3 hours of agent time the budget for a first answer (six tasks × two arms × two repetitions), or should the prereg freeze a smaller set?
2. `distilled-briefs` Q5 — do the two new `scripts/ci/` guards become steps in `skills-ci.yml`, or calls inside `test-skill-scripts.sh`?
3. `distilled-trust` Q7 — is three concurrent writers per wave the ceiling, or is that number the owner's to set?
4. `distilled-upstream` Q3 — the soft and hard `SKILL.md` line caps, in rendered lines.
5. `distilled-upstream` Q6 — do the local-only intake and ledger scripts live under `scripts/ci/` even though CI never runs them?

## Done, for this handoff

- `zhrn plan status` for each of the four slugs reports the first phase `done` only after a real gate; a phase with a `BASE` or `blocked` state is not done.
- `zhrn plan next --plan <slug>` reaches `all phases done; next: zhrn plan close` for a plan only when every phase carries an approvable verdict at the lane's mode and judge.
- `bash scripts/ci/validate-skills.sh && bash scripts/ci/test-skill-scripts.sh && bash scripts/ci/test-guards.sh && cd cli && bun test` pass on the final tree.
- The eval's result file exists, states one verdict per mode with the number behind it, and lists what stays unmeasured.
- Nothing in `skills/` changed except where a plan's requirement names it, and `skills/poteto/NOTICE.md` grew rows rather than losing them.
