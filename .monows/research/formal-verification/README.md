# Formal verification in zhrn: what to adopt and where it plugs in

Status: research note, 2026-12-20. Read-only investigation; nothing here is enforced or built yet. Nothing was installed or run: every runtime and several exit codes are unmeasured. Sources are listed at the end; "re-fetched" marks the ones the lead opened again after the workers. Companion note: `../zhrn-verification/README.md`.

## Verdict

zhrn should not pick one formal tool. It should be the part that **selects, generates and gates** checks: at onboard it detects what a repository can support, during a plan it turns each requirement into the strongest check that repository can run, and the existing `p:` proof contract refuses the phase when the check fails.

Three findings shape the design:

1. **The spec is the weak step, not the proof.** Given a spec, off-the-shelf models write verified code plus proof for 82% of Dafny tasks (44% Verus, 27% Lean), but writing a TLA+ spec from natural language was semantically right at best 8.6% of the time across 30 models, and an audit found arguably wrong reference specs in 80 of 161 entries of a curated Lean benchmark. A green verifier says the code matches the spec, never that the spec says what the owner meant. So zhrn's own value is the anti-vacuity gates, not the tool invocation.
2. **Most consumer languages have no production code prover.** TypeScript, Python and Go have none a harness should install by default. Rust (Kani) and C (CBMC) have bounded real-code checkers with named production users. Everywhere else the honest claim is "a model is verified and sampled against the code" or "a property held on N random inputs".
3. **zhrn already has the slots.** Proof classes and lane requirements exist (`cli/src/plan/types.ts:28`, `cli/src/plan/guard.ts:115`), rule R7 already refuses a proof that cannot fail (`guard.ts:198`), the Model rung (rung 2 of the five rungs in `skills/stages/retro/references/encoding-invariants.md`) is a bounded-model rung that `zhrn check formal` now runs, requirements already carry `acceptance:` that maps to a phase check (`skills/stages/to-plan/references/to-plan.md:32`), and `create-verify` is the precedent for a skill that generates a per-repo verifier.

**What the default path delivers, plainly.** For a TypeScript, Python or Go consumer with no JVM, the default is property tests plus `quint run`. Both are sampled, which is layer 3 (tests), not layer 4. Layer 4 arrives only when one of these is true: a JVM is present (TLC, `quint verify`), the repository is TypeScript and the owner accepts TLA-ts, the repository is Rust or C (Kani, CBMC), or a pure core is written in Dafny or Lean. Onboard should detect `java -version` and upgrade the selection, and the generated skill must print which layer each check reaches.

**The four things the owner named, and where each lands:**

| Named | Lands as | Applies when |
|---|---|---|
| TLA+ | a design model checked by TLC (JVM) or written in Quint; for TypeScript, TLA-ts derives it from the code | the change has states, ordering, retries or concurrency |
| model checker | TLC, Apalache, `quint verify` on a model; Kani, CBMC, TLA-ts on real code | as above, plus Rust and C code |
| Lean | a kernel-checked proof of a pure core or a model | maths-heavy or safety-critical cores; rare in application code (27% agent success) |
| proof checker | Lean/Rocq/Isabelle (small trusted kernel) or Dafny/Verus (trust the SMT solver) | Dafny is the practical first choice: one binary, documented exit code, 82% agent success |

## 1. What "formal" can honestly mean: coverage labels

| Label | What a pass means | Tools | Checked artifact |
|---|---|---|---|
| proof | all inputs, no bound | Lean 4, Rocq, Isabelle (small kernel); Dafny, Verus, Liquid Haskell (trust the SMT solver); F* (its SMT reliance was not confirmed on the current page) | Lean/Dafny program or model; Verus checks real Rust |
| model, exhaustive over a finite instance | every reachable state of a model with fixed small parameters | TLC; TLA-ts (real TypeScript, parameters bounded, numbers -3..3) | a separate model; the transpiled code for TLA-ts |
| model, bounded depth | no violation within N steps or unwindings | Apalache (`--length=N`), `quint verify` (default 10 steps), Kani (Rust), CBMC (C/C++) | a model for Apalache and Quint; the shipped code for Kani and CBMC |
| model, class not confirmed | – | Alloy 6, P, FizzBee (the report did not confirm their search mode) | a separate model |
| property, sampled | held on N generated inputs or traces | fast-check, Hypothesis, proptest, rapid; `quint run`; CrossHair | the shipped code (or a model for `quint run`) |
| conformance | the code's observed traces are allowed by the model | Quint `--mbt` traces, TLA+ trace validation, P's PObserve | links model to code |
| monitor | the action is refused as it happens | git hooks, Cedar/OPA, DFA contracts (AgentSpec, ContrAgent) | the running system |

### This does not conflict with the existing ladder

`encoding-invariants.md` orders layers by **how early a violation is refused** (shape, static, tests, formal, runtime, feedback, agent text). The five rungs tui proposed earlier (proof > model > property > example > judge) order by **how much of the input space a pass covers**. They are two axes. Recommendation: keep the seven layers as the authority and add coverage as a label inside layers 3 to 6: property tests sit in layer 3, proof and model checking in layer 4, monitors in layer 5, trace conformance in layer 6. No second ladder. The owner decided otherwise on 2026-12-20: the five rungs replace the seven layers (§ Decided).

## 2. Tool choice at onboard

The onboard `identity` finding already reads the manifests (`rows.md:7`). Map it:

| Finding | Default (low install cost) | Opt-in (heavier or younger) | Do not promise |
|---|---|---|---|
| any language, has a state machine, protocol, retry or concurrency design | Quint: npm, Node >= 18, `quint run` is sampled | `quint verify` (JDK >= 21 + Apalache); TLC (JVM 11+, exits 12 safety, 11 deadlock, 13 liveness, 150 parse) | that the model equals the code |
| TypeScript | fast-check properties | TLA-ts (checks real TS, no JVM, research preview, licence clause below); LemmaScript (tech preview) | "proved" TypeScript |
| Python | Hypothesis | CrossHair (finds counterexamples, not a proof); Nagini (JVM, typed subset) | "proved" Python |
| Go | rapid | Gobra (self-described prototype) | "proved" Go |
| Rust | proptest + Kani (`cargo kani`, bounded, used in Firecracker CI) | Verus, Creusot | unbounded claims from Kani |
| C/C++ | CBMC (bounded, documented exit codes) | – | unbounded claims |
| a small pure core, parser, money arithmetic, policy | Dafny: one executable, Z3 bundled, MIT, exit 4 on a verification error, compiles to JS/Go/Python | Lean 4 for maths-heavy cores | that the surrounding code is covered |
| authorization rules | Cedar (built for automated analysis) | – | – |

TLA-ts licence: it is MIT plus a clause that needs written permission to use the software as training, fine-tuning or evaluation data or "as input to any automated pipeline for training or improving any machine learning model", and to sell it as a hosted product (re-fetched). zhrn must not bundle or default to it before the owner reads that clause; a consumer opting in is the consumer's call.

## 3. Where it plugs into zhrn

### At onboard: create the capability, not the specs

- **New row `formal` in `rows.md`**, after `verify skill`: ✓ when a formal-verify project skill exists; fix: run a new `create-formal` skill; needs: skills, identity and gates findings.
- **New skill `skills/tools/create-formal`**, a sibling of `create-verify`, with the same write authority (only inside the generated skill's directory, uncommitted). It:
  1. **detects** languages and the shapes worth checking (state machines, round-trip encoders, idempotent handlers, arithmetic, access rules) and asks the owner to confirm the list;
  2. **selects** a tool per shape from the table above;
  3. **probes** each selected tool: a known-good fixture must report `pass` and a known-bad one must report `violation`, not merely non-zero. A missing JVM, a parse error (TLC exits 150) and a timeout are all non-zero too, so "non-zero" alone would let a broken setup pass the probe. Where a tool's violation exit code is undocumented, the probe records what the known-bad fixture returned and matches the counterexample text;
  4. **generates** the project skill: the rules (what a valid spec is, forbidden escape tokens), spec templates per shape, and one wrapper script that runs a tool under `timeout 280` and returns a distinct code per outcome: 0 pass, 10 violation, 20 inconclusive or timeout, 30 tool missing, 40 spec does not parse. It takes `--expect pass|violation` and exits 0 only on the expected outcome;
  5. proposes one line for `## Gate Commands`.
- This stays inside the PROJECT.md non-goal ("No edits to consumer repositories beyond the managed set", `.monows/PROJECT.md:16`) because it follows the `create-verify` precedent. Putting it in `zhrn install` would need the owner to change that non-goal.

### During the SDLC: specs are ordinary plan work

| Stage | Change | Why |
|---|---|---|
| grill / brainstorm lock | each requirement states its property in plain language ("for every X, never Y") next to `acceptance:`, and the owner approves that sentence | the only defence against a wrong spec is a human or independent reader of its meaning |
| to-plan | a requirement with a formal acceptance gets a spec-first phase: the spec and a deliberately broken variant land before the implementation | mirrors the existing red → green rule in `work-full.md:24` |
| work | red: the broken variant fails for the named reason; green: the real one passes. The spec file is frozen once judged | stops the cheap failure modes below |
| check | the `p:` line re-runs the wrapper; the independent judge (already required on high-risk) reviews the spec against the requirement, not the proof | the proof needs no judge; the spec's meaning does |
| retro | a repeated bug class is promoted to layer 4 through `encoding-invariants.md` | the ladder already defines this path |

### In the CLI: two options (owner chose B on 2026-12-20)

- **Option A, no grammar change (recommended first).** A formal check is one more command inside the existing `unit` or `integration` class. The positive run and the broken-variant run go in the same `p:` line, which already takes several tab-separated commands:

  ```
  p: P2 1 output,unit<TAB>formal-check --expect pass specs/plan.qnt<TAB>formal-check --expect violation specs/plan.broken.qnt
  ```

  A bare `! checker broken.qnt` is not enough: R7 accepts it (`proofIsTrivial`, `guard.ts:165-175`, only rejects `true`, `:`, `exit 0`, `echo`, `printf`), and it passes when the tool is missing. Cost: zero high-risk change. Limit: no lane can require a formal check.
- **Option B, new proof classes.** Add `property`, `model`, `proof` to `PROOF_CLASSES` and let a repository declare paths that require one (like `High-risk paths:`). Cost: a block-format change in `block.ts` and `guard.ts`, both high-risk paths, the "each once, in order" rule (`block.ts:133-134`) and the Lane Matrix in `check.md` must change together, and existing blocks need a migration.
- The note recommended A first. **The owner chose B: add the proof classes now.** Settled in the grill (§ Decided): a policy file names the paths, and the guard also checks a wrapper command pair. The architect report `adr-proof-classes.md` shows existing `p:` lines need no migration (`block.ts:130-134` filters the class list), so the irreversible part is the new names, which can never leave `PROOF_CLASSES` once a completed plan carries them.

## 4. Ways a formal check passes while the code is wrong, and the gate for each

| Failure | Seen in | Deterministic gate zhrn can add |
|---|---|---|
| checker switched off: `sorry`, `assume(false)`, `admit` | vericoding paper | wrapper greps the spec and proof files for the tokens and fails |
| postcondition weakened to `ensures true` | vericoding paper | spec frozen after judgment. The `v:` line records `judged-sha` and a `proof-hash` of the commands (`block.ts:18,37`), not the spec's content. Not traced: whether a commit after `judged-sha` already voids the verdict. If it does, reuse that; if not, the wrapper checks a recorded hash of the spec files |
| weak spec that a wrong program also satisfies | MutDafny, "specification hacking" thesis | a broken variant (mutant) must end in `violation`; run in the same `p:` line with `--expect violation` |
| the checker never fails at all (wrong flag, wrong exit code, tool missing) | exit codes differ per tool | the onboard probe requires the `violation` outcome on a known-bad fixture; R7 alone does not catch this |
| the model drifts from the code | TLA-Verus, Datadog | model-based test traces replayed on the code (Quint `--mbt`), or a real-code tool |
| the spec is simply wrong | TLA+ study 8.6%, CLEVER audit 80/161 | not machine-checkable: owner-approved plain-language property plus an independent judge |
| timeout or "inconclusive" read as pass | CBMC exit 5, Kani out of resources | wrapper maps both to failure |

## 5. Enforcement gaps to state, not hide

- A class label (`model`, `proof`) would be **declared, not proven**: the guard cannot tell that a command really runs a model checker. Same status as today's `judge: independent`.
- The spec hash freezes a file; an agent that controls the plan can still record a new hash. The gate is the judge reading the spec diff.
- Model-to-code conformance is sampled unless the tool checks real code.
- **F2 becomes a prerequisite.** The consumer pre-push re-runs proofs without `--no-proofs`; a model checker in a `p:` line then runs on every push. Fix F2 before any consumer gets a formal proof line.
- A missing toolchain should fail closed with the install command as the next action (the R8 pattern), never skip: a skipped check is a proof that cannot fail.
- The 300 s proof limit means bounds must be written in the command, so the label reads "bounded to N".
- Nothing here was measured. Runtime, memory and several exit codes need an install-and-run probe in a throwaway repository.

## 6. Order (revised after the owner's decisions of 2026-12-20)

1. F1 + F2 + L1. F1 is fixed by a built-in judges fallback in the guard (§ Decided). F2 is also a prerequisite for any formal proof line.
2. Proof classes `property`, `model`, `proof` in `cli/src/plan/types.ts` and `guard.ts`, with the Lane Matrix in `check.md` and a migration, high-risk lane, independent judge `opus`.
3. **Pilot on zhrn itself**: model the plan state machine and the merge driver (the trial the owner already approved), comparing a Quint model, TLA-ts on the real code, and fast-check properties. Verdict: does any catch a real bug. This gives layer 4 its first example and the new classes their first real use.
4. `create-formal` + the onboard row, TypeScript and Python first (property tests + Quint), with the wrapper, probe and anti-vacuity gates.
5. Rust and C adapters (Kani, CBMC) and a Dafny core when a consumer needs them.

Not to build: bundled toolchains, a new CI job in the zhrn repository (owner decision; consumers get a template), a runtime agent monitor beyond the existing hooks (research-grade; fixed-invariant monitors reported 6 to 13% recall on some model families).

## Decided (owner, 2026-12-20)

- This note and its source reports live in the repository, on PR #443.
- Independent judge for the high-risk plan: `opus` (in the `models.json` `judges` allowlist).
- Scope of the first plan (`.monows/plans/active/formal-gate.md`): consumer fixes, the consumer CI template, the proof classes and the pilot. The `create-formal` skill, the onboard row and repository slimming move to a later plan, so "one combined plan" no longer holds.
- Proof classes: add `property`, `model` and `proof` (option B), and have the guard also check a wrapper command pair, `--expect pass` plus `--expect violation`. The owner kept the classes after the architect's challenge (`adr-proof-classes.md`): a label alone is a word the guard cannot verify.
- Which path requires which class: a machine-read policy file read at the base commit, not a line in `AGENTS.md`. A repository that declares nothing gets no new requirement.
- F1 fix: the guard falls back to a judges list built into the binary when a consumer has no `models.json`, and the refusal's next action is corrected. This replaces "install writes a default `models.json`" after the architect's challenge (`adr-consumer-models.md`).
- Pilot tools: Quint, fast-check and TLA-ts. The owner accepts the TLA-ts licence clause for a pilot devDependency. Plan proofs use only tools that `bun install` provides; JVM-based checkers run locally.
- Ladder: the five rungs (proof, model, property, example, judge) replace the seven layers of `encoding-invariants.md`. The typecheck and codebase shape map to proof, replayed goldens to example, hooks and CI move to the enforcement-reach section, and agent text is not a check.
- Generation for consumers stays in a skill plus an onboard row; the consumer-write non-goal in `.monows/PROJECT.md` is unchanged.

## Open questions for the owner

None from this note. The owner refines the plan's Goal before `to-plan`, which also confirms the two working seam names (the wrapper subcommand and the policy file).

## Sources

Worker reports with verbatim quotes per URL, copied next to this note: `model-checkers.md`, `provers.md`, `agents-conformance.md`.

Re-fetched by the lead on 2026-12-20 (quote found on the page):
- https://arxiv.org/abs/2509.22908 : "27% in Lean, 44% in Verus/Rust and 82% in Dafny"
- https://arxiv.org/abs/2606.05792 : "8.6% semantic correctness"
- https://arxiv.org/abs/2605.23772 : "80 of 161"
- https://raw.githubusercontent.com/aidenybai/tla-ts/main/LICENSE : the added permission clause
- https://quint-lang.org/docs/model-based-testing : `--mbt`
- https://github.com/dafny-lang/dafny/blob/master/docs/DafnyRef/UserGuide.md : "4 -- verification errors"
- https://github.com/firecracker-microvm/firecracker/blob/main/docs/formal-verification.md : "We employ Kani"
- CBMC exit codes: NOT re-confirmed by the lead (worker quote only: CPROVER_EXIT_VERIFICATION_UNSAFE 10)

Worker-verified only (not re-opened by the lead): TLC exit codes, Quint install facts, Kani/Verus/CBMC details, MongoDB and Datadog conformance reports, AgentSpec, ContrAgent, the LTL-monitor recall bound, MutDafny, fast-check, Hypothesis, proptest, rapid, Cedar.

The read-only scout report on zhrn extension points arrived after the first draft and agrees with it: `PROOF_CLASSES` at `cli/src/plan/types.ts:28`, `proofIsTrivial` at `guard.ts:165-177`, no label or kind field on a `p:` line today, and the `proof-hash` is 12 hex of SHA-256 over the `p:` line's payload (`block.ts:110-116`). The repository claims above were also read by the lead directly.
