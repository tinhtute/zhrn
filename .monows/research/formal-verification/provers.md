# Code-level verifiers and proof checkers an agent can run headlessly

Date of research: 2026-12-20. Method: public web pages fetched with TinyFish. Every claim below that is not marked UNCONFIRMED is supported by a verbatim quote in the Evidence section, which lists the URL opened. Text inside pages was treated as data. No tool was installed or run, so no runtime was measured: every runtime cell is UNCONFIRMED. The harness must wrap each command in `timeout 280` and treat a timeout as failure.

Legend. MODEL means the prover checks a separate artifact (a spec or a rewritten program) that you must keep in sync with the code. REAL CODE means the checked artifact is the shipped source or its direct translation.

## 1. One row per tool

| Tool | Guarantee (and MODEL vs REAL CODE) | Target languages | Headless use, exit code, runtime | Install footprint, license | Spec-to-code link | Maturity / named production user |
|---|---|---|---|---|---|---|
| **Lean 4 (+Mathlib)** | all inputs; checks Lean code or Lean model (real code only if the code is written in Lean) | language-agnostic design model; real code only for Lean programs | `lake build` (elaboration error in a library counts as failure per Lake docs; exact exit code of `lake build` UNCONFIRMED); runtime UNCONFIRMED; Mathlib needs `lake exe cache get` to avoid full compile | elan toolchain + Lake; Mathlib via cache download; size UNCONFIRMED; license UNCONFIRMED (LICENSE page opened but text not rendered) | none by itself (model); via Aeneas (Rust) or LemmaScript Lean backend (TS) | mature proof assistant; user: AWS Cedar (`cedar-lean`) |
| **Loom / Velvet (Lean 4)** | all inputs; programs written in Velvet/Lean (a model unless code is authored there) | Lean-embedded imperative DSL | `lake build`; exit/runtime UNCONFIRMED; Loom README: z3, cvc5, uv downloaded by `lake build` | Lean+Lake; Loom pulls z3/cvc5/uv itself; license UNCONFIRMED | none (code is written in Velvet); LemmaScript translates TS to Velvet 2 | research-grade; named production user UNCONFIRMED |
| **Aeneas (Rust to Lean/F*/Coq/HOL4)** | all inputs; checks a pure translation of the REAL Rust (safe subset, via Charon/MIR) | Rust | `make`/`make test`/`make verify` for the repo itself; per-crate CLI UNCONFIRMED; runtime UNCONFIRMED | OCaml 5 + opam + Charon (rustup or nix); license UNCONFIRMED | transpiles MIR to a pure model; proof in the backend prover | research; production user UNCONFIRMED |
| **Dafny** | all inputs; checks the Dafny program (a MODEL of any non-Dafny system; real code only if Dafny is compiled) | Dafny; compiles to C#, Go, Python, Java, JavaScript | `dafny verify f.dfy`; exit 0 success, 4 verification errors, 2 syntax/type errors (documented); runtime UNCONFIRMED; `--verification-time-limit` exists | standalone executable, Z3 bundled in release; MIT; JVM/dotnet need UNCONFIRMED | compiles Dafny to target languages; or hand-written model plus tests (Cedar) | mature; AWS Cedar models the authorizer in Dafny |
| **Verus** | all possible executions, REAL Rust code (supported subset) | Rust subset | `./verus file.rs` (INSTALL.md says run `./verus`); exit code on failure UNCONFIRMED; runtime UNCONFIRMED | prebuilt zip (MacOS arm/x86, Windows, Ubuntu 24.04) + rustup toolchain; solver bundled UNCONFIRMED; license UNCONFIRMED | spec lives in the Rust source (ghost code erased) | active, README: "features may be broken and/or missing"; named production user UNCONFIRMED |
| **Kani** | all inputs WITHIN BOUNDS (unwind limits), REAL Rust code; may run out of resources | Rust (no concurrency) | `cargo kani` (like `cargo test`); `--harness <name>`, `--default-unwind <n>`; exit code UNCONFIRMED; runtime UNCONFIRMED | `cargo install --locked kani-verifier` then `cargo kani setup`; Linux x86_64, macOS x86_64/arm64; MIT/Apache-2.0 | harness `#[kani::proof]` calls real functions with `kani::any()` inputs; contracts | production CI at scale: Firecracker, s2n-quic |
| **Creusot** | all inputs, REAL Rust translated to Why3 (Coma) | Rust | `cargo creusot` (check install with `cargo creusot --help`); prove subcommand/exit UNCONFIRMED; runtime UNCONFIRMED | rustup + opam + `./INSTALL` from a git clone; LGPL-2.1 | transpiles Rust to Coma/Why3 | research; CreuSAT (verified SAT solver) is the largest example named; production user UNCONFIRMED |
| **Why3** | all inputs, checks WhyML (a model) ; extracts OCaml | WhyML; also IL for Rust/OCaml/Ada front ends | `why3 prove` UNCONFIRMED; exit/runtime UNCONFIRMED | OCaml + external provers (docs suggest Alt-Ergo, CVC4, Z3); license UNCONFIRMED | extraction to OCaml; front ends (Creusot etc.) translate to WhyML | mature research platform; production user UNCONFIRMED |
| **F*** | all inputs, checks F* code; extracts OCaml, F#, C (KaRaMeL), Wasm | F* / Low* | `fstar.exe file.fst` UNCONFIRMED; exit/runtime UNCONFIRMED | binary releases or OPAM; Apache-2.0; Z3 required UNCONFIRMED | extraction (KaRaMeL to C) | HACL* used in Firefox and Linux kernel (page names Mozilla Firefox) |
| **Coq / Rocq** | all inputs; checks Rocq model/extracted code | Rocq; extracts OCaml, Haskell, Scheme | `rocq compile file.v` (batch compile); non-zero on error UNCONFIRMED; runtime UNCONFIRMED | written in OCaml (install route UNCONFIRMED); LGPL-2.1 | extraction; Aeneas/other translators target it | CompCert (verified C compiler) |
| **Isabelle/HOL** | all inputs; checks a model (code generation exists, UNCONFIRMED) | Isabelle/HOL | `isabelle build` UNCONFIRMED; exit/runtime UNCONFIRMED | license/footprint UNCONFIRMED | code generation UNCONFIRMED | seL4 verified in Isabelle |
| **Liquid Haskell** | all inputs; checks REAL Haskell via refinement types (SMT) | Haskell (GHC plugin) | `ghc -fplugin=LiquidHaskell`; failure exit UNCONFIRMED; runtime UNCONFIRMED | cabal dependency + Z3 >= 4.15.1 on PATH; BSD-3-Clause | refinement annotations in source | production user UNCONFIRMED |
| **CBMC** | all inputs WITHIN loop-unwinding bounds; REAL C/C++ code | C, C++ | `cbmc file.c --function harness`; documented exit codes: 0 safe, 10 unsafe, 5 inconclusive, 1 usage; runtime UNCONFIRMED | binaries (.msi/.deb/brew); 4-clause BSD | harness functions call real code with nondeterministic inputs | AWS (proofs of AWS C code, per cbmc-starter-kit FAQ) |
| **JBMC** | within bounds; REAL Java bytecode | Java | `jbmc` UNCONFIRMED; exit/runtime/license UNCONFIRMED | build from CBMC sources (README) ; binaries UNCONFIRMED | bytecode analysis | production user UNCONFIRMED |
| **OpenJML** | deductive proof of Java against JML specs (all inputs); also runtime assertion checking | Java (JML) | CLI exists (LSP too); exact command/exit UNCONFIRMED | footprint/license UNCONFIRMED | specs in JML comments on real Java | user UNCONFIRMED |
| **Nagini** | all inputs (modular), REAL Python (static typed subset) | Python 3.12-3.14 | run `nagini file.py` UNCONFIRMED; exit/runtime UNCONFIRMED | pip + Java 11+; Docker image exists with Z3+Boogie; license UNCONFIRMED | translates Python to Viper | research (ETH); user UNCONFIRMED |
| **CrossHair** | SAMPLED symbolic exploration; finds counterexamples, does not prove | Python | `crosshair check mypkg/`; exit code UNCONFIRMED; runtime UNCONFIRMED | pip; license UNCONFIRMED | executes real code with symbolic inputs | user UNCONFIRMED |
| **deal** | mixed: runtime contracts, property tests, a static checker and some SMT proving; strength UNCONFIRMED | Python | `python -m deal test|lint|prove` UNCONFIRMED | pip; zero-dependency runtime; license UNCONFIRMED | decorators on real code | "runs on production by multiple companies" but none named |
| **Gobra** | all inputs (modular), REAL Go code with annotations | Go | `java -jar -Xss128m gobra.jar -i file`; exit UNCONFIRMED; runtime UNCONFIRMED | JVM + SBT build or fat jar; Z3 (`Z3_EXE`) and optionally Boogie+Mono; license UNCONFIRMED | translates Go to Viper | VerifiedSCION and Centre for Cyber Trust |
| **Theorem (TypeScript)** | all inputs per contract, via Z3, on annotated TS (soundness caveats UNCONFIRMED) | TypeScript | `theorem verify src/`; `--strict` exits 1 on failure; runtime UNCONFIRMED | npm `theoremts theoremts-cli`; MIT; 11 GitHub stars at fetch | contracts (`requires`/`ensures`) in source | none; tiny project |
| **LemmaScript (TypeScript)** | all inputs, on a TS subset, via Dafny or Lean+Velvet; tech preview | TypeScript subset | `lsc check --backend=dafny src/f.ts`; exit/runtime UNCONFIRMED | npm `lemmascript`; Node >= 18 + Dafny >= 4.x, or elan+Velvet 2 branch | transpiles TS to Dafny/Lean with `//@` annotations; reusable GitHub Actions workflow | tech preview; user UNCONFIRMED |
| **Z3** | satisfiability only; a backend, checks whatever formula you give it (a MODEL) | language-agnostic (SMT-LIB) | `z3 file.smt2` prints sat/unsat; exit-code semantics UNCONFIRMED so wrap output | prebuilt binaries, CMake build; MIT | none; you write the encoding | embedded in Dafny, Verus, F*, Liquid Haskell, Gobra (see rows) |
| **cvc5** | satisfiability only; a backend, a MODEL | language-agnostic (SMT-LIB) | cvc5 binary; exit codes/runtime UNCONFIRMED | prebuilt binaries, C++; license UNCONFIRMED (README says "see file COPYING") | none | user UNCONFIRMED |

Evidence keys per row are in section 5. Rows with "UNCONFIRMED" cells mean no page I opened stated the fact.

## 2. Per-language summary

| Language | Best available code-level verifier | Verdict |
|---|---|---|
| TypeScript | LemmaScript (TS subset to Dafny or Lean, "tech preview"); Theorem (Z3 contracts, 11 stars at fetch) | **None usable as a default gate.** Both are young; LemmaScript's own README calls itself a tech preview and a third-party survey says "there is no mainstream way to prove TypeScript code correct." Usable only as opt-in on a pure, annotated subset. |
| Python | Nagini (Viper, REAL code, typed subset, JVM 11+ and Python 3.12-3.14); CrossHair (symbolic, finds counterexamples, not a proof); deal (contracts) | **None usable as a proof gate for ordinary code.** Nagini needs a JVM and a restricted typed subset; CrossHair and deal are bug finders, so a pass is not a proof. |
| Go | Gobra (Viper; README: "prototype verifier") | **None usable.** Needs JVM, sbt build or fat jar, a Z3 binary and annotated `.gobra` files. Only named users are research projects (VerifiedSCION). |
| Rust | Kani (bounded, REAL code, `cargo kani`); Verus (all executions, REAL code, subset); Creusot (Why3) | **Usable.** Kani is the only one with a named production CI user (Firecracker) and a plain cargo workflow. Verus and Creusot need heavier setup and spec-writing. |
| C | CBMC (bounded, REAL code, documented exit codes 0/10/5) | **Usable.** AWS reports using it on C code. Bounded, so it proves "within unwind N", not "always". |
| Java | OpenJML (JML, deductive) and JBMC (bounded bytecode) | **Not confirmed usable.** Both exist, but I could not confirm CLI, exit codes or footprint from pages opened. |

## 3. Proof-checker trust

| Group | Tools | What you trust | Source |
|---|---|---|---|
| Small trusted kernel (LCF or type-checker style) | Lean 4, Rocq, Isabelle | A small kernel; tactics and automation are untrusted and their output is re-checked | Lean, Rocq and Isabelle quotes in section 5 |
| Kernel-checked even with automation | Velvet (on Lean) | Lean's kernel, per its own site; Velvet 2 also drops external Z3/cvc5 | Velvet and LemmaScript quotes |
| Trust the SMT solver and the VC generator | Dafny (Boogie + Z3), Verus ("relies on powerful solvers"), F* (SMT-based automation; UNCONFIRMED on current page), Liquid Haskell (Z3), Gobra and Nagini (Viper, Z3), Theorem (Z3), CrossHair (SMT) | A large, unverified solver plus the tool's translation | Dafny, Verus, Liquid Haskell, Gobra quotes |
| Trust the bounded model checker | CBMC, JBMC, Kani | The decision procedure plus unwinding bounds. A pass means "no violation within bounds" | CBMC and Kani quotes |
| Mixed | Why3, Creusot | Why3 delegates to automated and interactive provers, so trust depends on which prover discharged each goal | Why3 quote |

Caveat: I did not open a page that states "SMT proofs are not kernel-checked" in so many words. That reading comes from the quoted architecture (VCs sent to an SMT solver). Whether Isabelle, Lean and Rocq's small kernels are *the only* sound checks is argued here, not quoted.

## 4. What is realistic for an agent to run on ordinary application code today

Argued from the rows.

1. **Rust and C application code can get a real, gated, headless proof-ish check now.** Kani (`cargo kani`) and CBMC (documented exit codes 0, 10, 5) both check the REAL code through a harness that replaces test inputs with nondeterministic ones, and both have named production CI users (Firecracker; AWS C code). Honest label: bounded. Treat CBMC exit 5 (inconclusive) and a timeout as failure, not pass.
2. **TypeScript, Python and Go have no prover a harness should install by default.** The TypeScript options are one tech preview and one 11-star project; Python's Nagini needs a JVM and a typed subset; Go's Gobra is a JVM prototype. For these languages the harness cannot honestly say "formally verified code". It can only say "a hand-written model is verified", or "this pure TypeScript subset is verified (opt-in)".
3. **For those languages the honest route is a verified MODEL plus a link to the code.** Dafny (documented exit code 4 on verification error, Z3 bundled, MIT) and Lean prove a model; Dafny compiles to JavaScript, Go and Python, so a small pure core can be verified and shipped. AWS Cedar models the authorizer in Dafny and Lean, not the shipped Rust, so the model/code gap is real and is bridged by testing, not proof. Spec-to-code linking tools beyond that (trace validation, model-based tests) are outside this report.
4. **Install footprint decides what survives a git hook.** Kani is one cargo command plus setup; Dafny is one standalone executable with Z3 included; CBMC is a package. Gobra, Nagini, Creusot, Aeneas and Lean+Mathlib each need a JVM, opam or a large cache. A hook that runs on every commit needs a pinned, cached toolchain, or CI-only.
5. **Exit codes are not uniform.** Dafny and CBMC document theirs. SMT solvers print `sat`/`unsat` text and I could not confirm exit code semantics, so any solver-based step needs a wrapper that parses output and fails on anything but the expected answer.

### Three findings that most change a design decision
- No TypeScript, Python or Go verifier is production-grade; the harness must not promise code-level proof there and should label what it checks (MODEL vs REAL CODE vs sampled).
- Only Rust (Kani) and C (CBMC) have a REAL-CODE tool with named production CI use, and both are bounded; the pass/fail contract must treat inconclusive and timeout as failure.
- Exit-code behaviour is documented for Dafny, CBMC and Lake only; every other command needs a wrapper that is itself tested on one passing and one failing fixture.

## 5. Evidence (URL opened + verbatim quote)

- "Lean's minimal trusted kernel guarantees absolute correctness in mathematical proof, software and hardware verification." — <https://lean-lang.org/>
- "For libraries, any elaboration error counts as a test failure, including failures of #guard -style commands." — <https://lean-lang.org/doc/reference/4.35.0/Build-Tools-and-Distribution/Lake>
- "In order to save time compiling all of mathlib and its dependencies, run `lake exe cache get`." — <https://github.com/leanprover-community/mathlib4/wiki/Using-mathlib4-as-a-dependency>
- "`cedar-lean` contains the Lean formalization of, and proofs about, Cedar." — <https://github.com/cedar-policy/cedar-spec>
- "Velvet is foundational: its correctness does not rely on any non-standard axioms and is checked by Lean's kernel." — <https://velvetprover.dev>
- "Loom depends on `z3`, `cvc5`, and `uv`." — <https://github.com/verse-lab/loom>
- "It relies on a translation from Rust's MIR internal language to a pure lambda calculus." — <https://github.com/AeneasVerif/aeneas>
- "verifying that the program meets its specifications, by translating the program to verification conditions and checking those with Boogie and an SMT solver, typically Z3;" — <https://github.com/dafny-lang/dafny/blob/master/docs/DafnyRef/UserGuide.md>
- "* 4 -- verification errors" — <https://github.com/dafny-lang/dafny/blob/master/docs/DafnyRef/UserGuide.md>
- "A compatible version of the required Z3 solver is included in the release." — <https://github.com/dafny-lang/dafny/blob/master/docs/DafnyRef/UserGuide.md>
- "First, we model Cedar’s authorization engine and validator in the Dafny verification-aware programming language." — <https://www.amazon.science/blog/how-we-built-cedar-with-automated-reasoning-and-differential-testing>
- "Dafny itself is licensed under the MIT license." — <https://github.com/dafny-lang/dafny>
- "Verus currently supports a subset of Rust (which we are working to expand)" — <https://github.com/verus-lang/verus>
- "statically checks that the executable Rust code will always satisfy the specifications for all possible executions of the code." — <https://github.com/verus-lang/verus>
- "Verus provides first-tier support to relatively recent OS distributions (MacOS, Windows and Ubuntu)." — <https://github.com/verus-lang/verus/blob/main/INSTALL.md>
- "Since Kani uses model checking, Kani will either prove the property, disprove the property (with a counterexample), or may run out of resources." — <https://model-checking.github.io/kani/>
- "cargo install --locked kani-verifier" — <https://model-checking.github.io/kani/install-guide.html>
- "Kani is distributed under the terms of both the MIT license and the Apache License (Version 2.0)." — <https://github.com/model-checking/kani>
- "We employ Kani, a formal verification tool written specifically for Rust" — <https://github.com/firecracker-microvm/firecracker/blob/main/docs/formal-verification.md>
- "Kani is deployed in production CI at scale: proof harnesses run on every code change in Firecracker" — <https://arxiv.org/html/2607.01504v1>
- "Creusot works by translating Rust code to Coma, an intermediate verification language of the Why3 Platform." — <https://github.com/creusot-rs/creusot>
- "CreuSAT is a verified SAT solver written in Rust and verified with Creusot." — <https://github.com/creusot-rs/creusot>
- "Why3 is a platform for deductive program verification." — <https://www.why3.org/>
- "relies on external theorem provers, both automated and interactive, to discharge verification conditions." — <https://www.why3.org/>
- "EverParse-generated parsers validate messages in the Hyper-V virtual networking stack." — <https://fstar-lang.org/>
- "to machine-check these proofs by a relatively small certification "kernel";" — <https://rocq-prover.org/about>
- "The `rocq compile` (equivalently, `rocq c`) command compiles a Rocq proof" — <https://rocq-prover.org/doc/V9.0.0/refman/practical-tools/coq-commands.html>
- "Such verified compilers come with a mathematical, machine-checked proof that the generated executable code behaves exactly as prescribed by the semantics of the source program." — <https://compcert.org/>
- "The Rocq Prover is written in OCaml." — <https://rocq-prover.org/about>
- "Isabelle is a generic proof assistant." — <https://isabelle.in.tum.de/>
- "a proof kernel, using abstract types to ensure soundness and eliminate the need to store proofs." — <https://arxiv.org/html/1907.02836v2>
- "It is the basis for the seL4 project, under which an entire operating system kernel was verified, proving full functional correctness" — <https://arxiv.org/html/1907.02836v2>
- "You will need to have the Z3 SMT solver version `4.15.1` or newer installed and available in your `PATH`." — <https://github.com/ucsd-progsys/liquidhaskell>
- "The verification is performed by unwinding the loops in the program and passing the resulting equation to a decision procedure." — <https://github.com/diffblue/cbmc>
- "#define CPROVER_EXIT_VERIFICATION_UNSAFE 10" — <https://raw.githubusercontent.com/diffblue/cbmc/cbmc-6.6.0/src/util/exit_codes.h>
- "There are two basic approaches that we have used at AWS to verify C code using CBMC" — <https://github.com/model-checking/cbmc-starter-kit/wiki/Frequently-Asked-Questions>
- "JBMC is a Bounded Model Checker for Java programs." — <https://github.com/mre/jbmc/blob/master/README.md>
- "That is, OpenJML does deductive program verification to check that a program's implementation (in Java) satisfies its specification (in JML)." — <https://www.openjml.org/>
- "Nagini is an automatic verifier for statically typed Python programs, based on the Viper verification infrastructure." — <https://github.com/marcoeilers/nagini/blob/master/README.rst>
- "Install Java 11 or newer (64 bit) and a Python version between Python 3.12 and 3.14 (64 bit)." — <https://github.com/marcoeilers/nagini/blob/master/README.rst>
- "It uses an SMT solver (a kind of theorem prover) to explore viable execution paths and find counterexamples for you." — <https://github.com/pschanely/CrossHair>
- "crosshair check mypkg/" — <https://crosshair.readthedocs.io/en/latest/contracts.html>
- "Formal verification: prove that your code works for all input (or find out when it doesn't)." — <https://github.com/life4/deal>
- "runs on production by multiple companies since 2018." — <https://github.com/life4/deal>
- "Gobra is a prototype verifier for Go programs, based on the Viper verification infrastructure." — <https://github.com/viperproject/gobra>
- "Gobra is used in the VerifiedSCION and Centre for Cyber Trust projects to verify correctness and security properties of substantial codebases." — <https://www.pm.inf.ethz.ch/research/gobra.html>
- "java -jar -Xss128m path/to/gobra.jar -i path/to/file" — <https://github.com/viperproject/gobra>
- "Formal verification for TypeScript — prove your code is correct for all inputs using Z3 SMT solver." — <https://github.com/theoremts/theorem>
- "`--strict` (exit 1 on failure, for CI)" — <https://github.com/theoremts/theorem>
- "the core idea is there, but support, semantics, and ergonomics are still evolving." — <https://github.com/midspiral/LemmaScript>
- "lsc check --backend=dafny src/myModule.ts" — <https://github.com/midspiral/LemmaScript>
- "Nothing here is a custom dialect: it’s a *subset* of TypeScript, plus comment annotations." — <https://docs.lemmascript.org/subset>
- "there is no mainstream way to prove TypeScript code correct." — <https://dbggr.dev/articles/formal-verification-typescript>
- "Z3 is a theorem prover from Microsoft Research." — <https://github.com/Z3Prover/z3>
- "It is licensed under the MIT license." — <https://github.com/Z3Prover/z3>
- "cvc5 is a tool for determining the satisfiability of a first order formula modulo a first order theory (or a combination of such theories)." — <https://github.com/cvc5/cvc5>
- "Rather than adding run-time checks, Verus instead relies on powerful solvers to prove the code is correct." — <https://github.com/verus-lang/verus>
- "Velvet 2 does not require a Loom checkout or external Z3/cvc5 binaries." — <https://github.com/midspiral/LemmaScript>

## 6. Not researched or unconfirmed overall
Verify pass result: 41 of 43 cited URLs still contain their quotes verbatim; the F* homepage was redesigned during the session, so its two earlier quotes (SMT-based automation, "production in several projects") were dropped and one new quote added from the current page. KeY (page opened only showed a symposium notice), Isabelle CLI, Why3 CLI, Verus exit code and license, Z3/cvc5 exit codes, Lean/Mathlib license and size, all runtimes, Aeneas CLI, Creusot prove command. These need an install-and-run probe in a throwaway directory, not more reading.
