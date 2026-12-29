# Playbook: check
Durable `gate` runs automated checks and records the verdict in `## Validation`; `work` runs it after every phase. `full` includes the gate and adds the complete Security, Performance, Architecture, and Code Quality review, once, on the final phase of a plan whose lane requires it.
## Lane Matrix
This table is the reference for lane → proof, review depth, and judge. The commit-time guard (`zstack-cli plan guard`, called by the hooks from `scripts/install-git-hooks.sh`) applies its own coded checks at the effective lane: a changed path that matches a built-in risky glob or an `AGENTS.md` `- High-risk paths:` glob raises the declared lane to `high-risk` (R6). Only an `AGENTS.md` that lists no high-risk path falls back to its `- Always-review paths:`, and a `- Review-exempt paths:` match never raises the lane (`AGENTS.md` itself is never exempt). Otherwise the `- Always-review paths:` line feeds only `zstack-cli check risk` and the Land verdict ([check-risk.md](check-risk.md)), not the lane. The guard does not read these rows, so a change here needs the same change in the guard.

| Lane | Required proof | Final check mode | Review depth | Judge |
|---|---|---|---|---|
| `tiny` | `output` | `bounded` | scoped review of the diff | `same-session` allowed |
| `normal` | `output`, `unit` | `gate` | automated gate and plan alignment; no manual review | `same-session` allowed |
| `high-risk` | `output`, `unit`, `integration` | `full` | complete four-area review | `independent` |

**Formal classes and the proof policy:** past the lane's three classes, a proof set may list `property` (a property-based test), `model` (a model check) and `proof` (a machine-checked proof), in the order `output` < `unit` < `integration` < `property` < `model` < `proof`. No lane requires them; `.monows/proof-policy.json`, read at the range base (at commit time, the default branch's fork point), does. It is version 2, one entry per code domain: `{"version":2,"domains":[{"name":"<name>","globs":["<glob>"],"class":"<class>","checks":["zstack-cli check formal --expect pass -- <cmd>","zstack-cli check formal --expect violation --violation-exit <n> -- <cmd>"]}]}` (or `--violation-match <regex>`). When a changed path matches a domain's glob, an approvable gate line is refused (`POLICY:`) unless the gated phase's current proof set lists that domain's class. The domain's checks need not be in the set: `zstack-cli plan guard --range`, which CI runs on every PR, runs them again on each range that touches the domain, with or without a plan, and refuses (`COVERED:`) when one fails or when all of them together pass 300 s. `create-formal-verification-skill` sets a domain up. No policy file at the base requires nothing; one that does not parse is refused (fail closed). A change to the policy file raises the lane to `high-risk`, and a change that takes something away from a domain is refused (`POLICY WEAKEN:`) unless a plan `## Log` decision line in the same change approves that part: `approve removing <name> from .monows/proof-policy.json` for the whole domain, or `<name> glob <glob>`, `<name> class <class>` (moved earlier) or `<name> check <n>` (dropped or edited; a new `--synced` digest needs no line) in place of `<name>`.

Whether a green PR needs a person is a separate, commit-bound verdict: [check-risk.md](check-risk.md).

**Final check mode rule:** `full` IF the plan's lane is `high-risk` or the owner explicitly invoked `check full`; else the lane's mode above. A plan's existence or its phase count never selects `full`. Report the rule as the reason: `mode: full (lane high-risk)`, `mode: full (explicit)`, `mode: gate (lane normal, final phase)`.
## Preconditions and Modes
1. Preserve invocation intent:
   - `auto` (default) — a direct change → resolve to `bounded` without reading any plan; a named durable initiative → `gate`, and invalid initiative state never falls back to `bounded`. Ambiguous → ask. `auto` never resolves to `full`, and an active plan's mere existence never selects `gate`.
   - `gate`, `full` (never run by `work`), `bounded` (aliases: `simple`, `review`).
2. Durable → read [check-durable.md](check-durable.md) now.
3. After the preflight succeeds, print the resolved mode before running checks or writing state: `mode: {resolved} ({reason})`. A failed preflight reports its blocker instead.

**Zero-write rule:** `bounded` is always response-only and never appends to Validation. Invocation intent wins: an active plan never upgrades `bounded`.
## Steps
1. **Load scope** — the diff and verification commands; gate/full also the phase and the `## Log`/`## Validation` tails.
2. **Classify** — depth by blast radius; scope on target, drift, or incomplete (a surface violation blocks a clean verdict).
3. **Run the automated gate** — tests, types, lint, build, in repository order. Run the proof commands with `zstack-cli check proof -- "cmd1" "cmd2"`, which runs each via `sh -c` and keeps each exit code (never let a pipe hide it). Fail closed: `zstack-cli` missing (exit 127) or a release without the subcommand (exit 2, `error: unknown command` on stderr) → report the missing dependency and stop; no verdict is written. Cite the raw commands.
4. **Plan alignment** (gate/full) — `check-durable.md` step 4.
5. **Manual review** — `gate` does not perform manual review; the gate, plan alignment, and proof classes are its whole check. `full`, or `bounded` on a diff: read [check-review.md](check-review.md) now.
6. **Proof classes** — the lane's required proof from the Lane Matrix; record the classes you proved in the entry's `proof_classes:` line. A missing class blocks an approvable verdict: name it in `proof_gaps:`. **Prove it works:** a runtime change's `output` proof is its exercise: read [check-exercise.md](check-exercise.md).
7. **Verdict** — a `critical` finding or plan contradiction → `REQUEST_CHANGES`; `major` findings → at least `APPROVE_WITH_REQUESTS`; else `APPROVED` (severity scale: § Output Format). Declare the judge (`same-session` IF you authored the diff, else `independent`) and the model; `independent` is a declared label, obtained by dispatching the `verifier` agent, and nothing in this file proves it. A `same-session` approval names one aspect not independently verified. `full` and `high-risk` require `judge: independent` (Lane Matrix), a `judge_model:` from `models.json` `judges`, and the `judged_sha:` the judge reviewed ([check-validation.md](check-validation.md)).
8. **Evidence and plan state** (gate/full) — `check-durable.md` steps 8–11.

## Output Format
```text
mode: gate | full | bounded
depth: quick | standard | deep
scope: on target | drift | incomplete
gate: pass | fail
verdict: APPROVED | APPROVE_WITH_REQUESTS | REQUEST_CHANGES
judge: independent | same-session (judge_model: {model identifier})
enforcement: hook | ci | local-only
verification: exact command -> pass | fail | not-run
proof_gaps: none | exact missing classes
findings: none | one line per finding (below)
```

One severity scale for every check reference: `critical` (a failing run, a bug a user would hit, a plan contradiction; a finding called a "blocker" is `critical`, unlike a plan-state blocker in Current State), `major` (a defect or gap that should be fixed before merge but does not break the intent), `minor` (a nit or follow-up). Each finding is one line: `findings: F1 | major | path/file.ts:42 | <evidence> | <repro command>`. Fields: id, severity, `file:line`, evidence, repro; a finding with no command to run (a Spec gap, a judgement flag) writes `none` as its repro.

## Verdict Reuse
A `full` verdict recorded at a head SHA satisfies any later check on that change, and a `gate` or `bounded` verdict satisfies only a later check of the same mode: at the same head, or at a new head the `git patch-id` and base-change rule in the `poteto` skill's `autonomous-run.md` playbook carries it to. Any other new patch-id needs a new verdict. The Land risk judge ([check-risk.md](check-risk.md) § Judge) is briefed with that verdict and its `findings:` lines and does not redo that review: it re-runs no gate the verdict already ran. When `zstack-cli check risk` reports any `hits`, the verdict is needs-review and no judge runs; when `hits` is empty, the judge decides every row of check-risk.md § Checks and the Judgment Test, and its `## Risk` verdict stays bound to one head SHA.
