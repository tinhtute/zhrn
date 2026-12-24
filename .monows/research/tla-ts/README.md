# Formal pilot: fast-check and TLA-ts over cli/src

Plan `formal-gate`, R10 and R11, measured 2026-12-21. Every file that `git ls-files cli/src` lists has one Triage row; every `fits` cell has one Results row and a check under `cli/tests/formal/<module>/` with a broken variant that must fail. Conventions: `cli/tests/formal/_lib/CONVENTIONS.md`. Each module's `TRIAGE.md` holds the reasoning and the repro commands this note cites.

Run: `bash scripts/ci/test-formal-pilot.sh` (76 checks as expected, 0 local-only; re-run 2026-12-25 in `formal-domains`: fast-check 90.10 s, TLA-ts 30.71 s, total 122.98 s on 4 shared cores, against the 240 s budget), and `bash scripts/ci/test-formal-pilot.sh --check-report` for this note. `cli-ci.yml`, job `formal-domain`, runs the `installer-*`, `transaction-plan` and `projection-documents` modules; no workflow runs the rest or the report check yet (`[local]` in `AGENTS.md`). `ci: yes` in the Results table means a check can run in CI (it is not `local-only`), not that a workflow runs it.

## Verdict per tool

The criterion (owner grill 2026-12-19) is whether the tool caught a real bug.

- **fast-check: yes.** 29 checks on the real code are behind 13 of the 14 findings below: 10 are defects a failing check reproduces, `r7-gap` is a gap in the policy, `term-only-timeout` is hardening, and `registry-race` was found by reading the code, not reproduced. Among the reproduced defects are two that lose user data (`gitignore-bytes`, `orphan-begin`) and one that deletes a file the plan never named (`trailing-slash`). It fits most pure or dependency-injected code and runs in about a tenth of a second per check.
- **TLA-ts: yes, once.** 6 checks. A crash step added to the hand model of the mutation lock broke `lock => some process is mutating` (exit 12): `orphan-lock`. Elsewhere it re-proved rules already tested. It runs extracted real code only for small pure helpers (`verbs.ts` nextLine, `runtime/detect.ts`); classes, async code and process I/O stay out of reach.
- **Quint: no, removed 2026-12-24** (plan `formal-domains`). Its 5 checks were hand models and none found a bug. Each restated a state machine that fast-check samples on the real code, so a model and the code could drift apart without a failing check. The plan maps each check to the one that still covers it.

## Can one model replace the 10 test-plan-guard.sh rows of plan-invariants.tsv?

No. The rows proven by `test-plan-guard.sh` are R2-PROOF, R3-JUDGE, RENAME, PS15, PS17, P1, P2, P5, P6 and REVSPEC (`--range`). Seven of them rest on git and process behaviour a model abstracts away: a proof re-run and its exit code (R2-PROOF), a copy against a `git mv` (RENAME, P6), an unresolvable range base exiting 3 (REVSPEC), the judge and mode read from committed lines (R3-JUDGE, P1) and Goal text the guard does not read (P5). The pilot models touch the other three only in part: the `plan-verbs` TLA-ts check covers which close, gate and unblock lines `nextLine` suggests (PS15, PS17), and the `plan-guard` TLA-ts model covers the repeated-proof-set refusal, a rule beside P2 (a proof set edited in place) rather than P2 itself, without merge parents. A model would add a second source of truth beside `guard.ts`; the rows stay as they are, and the models stay beside them as design checks.

## Bugs found

Plan `formal-gate` found these and fixed none, since each fix changes a public refusal, an exit code or installer output. Plan `pilot-fixes` (owner decisions 2026-12-21) fixed all fourteen and both latent items: each strict property that failed before now runs in the pass check, or, where no strict property fits, a unit test that failed on the pre-fix commit `e933d35f` holds the fix (the `check` column). The repro is in the named `TRIAGE.md`.

| id | file | tool | finding | repro | check |
|---|---|---|---|---|---|
| gitignore-bytes | `cli/src/installer/uninstall.ts` | fast-check | uninstall rewrites a pre-existing `.gitignore` instead of restoring its bytes (`a` comes back as `a\n`) | `installer-uninstall/TRIAGE.md` | `gitignoreBytes` property; `uninstall.test.ts` |
| empty-agents | `cli/src/installer/uninstall.ts` | fast-check | uninstall deletes a pre-existing empty or whitespace-only `AGENTS.md` | `installer-uninstall/TRIAGE.md` | `emptyAgents` property; `uninstall.test.ts` |
| orphan-begin | `cli/src/projection/documents.ts` | fast-check | an `AGENTS.md` with a BEGIN marker and no END loses the owner's text on the second install or update | `projection-documents/TRIAGE.md` | refuses exactly an orphan BEGIN (property); install and update refuse naming the line |
| trailing-slash | `cli/src/transaction/plan.ts` | fast-check | `f` and `f/` pass the one-op-per-target refusal, so `[write f, remove f/]` deletes `f` | `transaction-plan/TRIAGE.md` | `oneOpPerTarget` property (`f/`, `f//`, `f/.`); `plan.test.ts` |
| rollback-dirs | `cli/src/transaction/plan.ts` | fast-check | a failed transaction leaves the parent directories it created | `transaction-plan/TRIAGE.md` | `rollbackKeepsTree` property; `plan.test.ts` |
| orphan-lock | `cli/src/transaction/plan.ts` | TLA-ts | a stale mutation lock is never recovered after a crash | `transaction-plan/TRIAGE.md` | `lock.tlats` `noOrphan` (takeover by pid and host); SIGKILL child test in `plan.test.ts` |
| two-logs | `cli/src/plan/baseline.ts` | fast-check | with two `## Log` sections, appendToLog writes into both | `plan-baseline/TRIAGE.md` | `appendToLog` and `zhrn plan baseline` refuse, naming the second line (`baseline.test.ts`) |
| refusal-order | `cli/src/plan/merge.ts` | fast-check | when both sides clash on two keys, the refusal names a different key by argument order | `plan-merge/TRIAGE.md` | names the first clashing key in sorted order (property; `merge.test.ts`) |
| split-surrogate | `cli/src/plan/refuse.ts` | fast-check | truncating a refusal can split a surrogate pair | `plan-refuse/TRIAGE.md` | `fit()` clips on code points (property; `refusals.test.ts`) |
| r7-gap | `cli/src/plan/guard.ts` | fast-check | the trivial-proof rule passes proofs that cannot fail but run a command (`bun test \|\| true`); policy, the code matches its stated scope | `plan-guard/TRIAGE.md` | `complete` property in the pass check; `&&`/`||`/`;` evaluator, 14 `test-plan-guard.sh` cases |
| glob-exit-3 | `cli/src/check/risk.ts` | fast-check | `zhrn check risk` exits 3, not the documented 2, on a glob the matcher refuses | `check-risk/TRIAGE.md` | exit 2 (property; `risk.test.ts`) |
| null-manifest | `cli/src/installer/manifest.ts` | fast-check | a `null` manifest gives a raw TypeError, not the ManifestError message (exit still 1) | `installer-manifest/TRIAGE.md` | `refuses null` property |
| term-only-timeout | `cli/src/check/formal.ts` | fast-check | a timeout sends SIGTERM only, never SIGKILL (hardening; also `proof.ts`) | `check-formal/TRIAGE.md` | SIGKILL 3 s after SIGTERM (`formal.test.ts`, `proof.test.ts`) |
| registry-race | `cli/src/installer/registry.ts` | fast-check | register and unregister rewrite the registry without a lock (read, not reproduced) | `installer-registry/TRIAGE.md` | registry lock and atomic rename; six-process test in `registry.test.ts` (150 of 150 kept) |

Open, found after the fourteen: `update-uninstalled` (`installer/update.ts`, fast-check, plan `formal-domains`): `zhrn update` overwrites a `.monows/WORKFLOW.md` zhrn does not manage and saves no copy. Repro in `installer-uninstall/TRIAGE.md`; reported there and not fixed.

Latent, not counted, both fixed in `pilot-fixes`: `legacy-name` (`installer/paths.ts` maps `a/b` and `a_b`, and `a/b` and `a_2Fb`, to one saved name; install and update now refuse two managed paths with one saved name), `entryPhase` without a word boundary (`plan/guard.ts`; now needs a boundary before `phase`, with a test).

## Triage

| file | fast-check | tla-ts |
|---|---|---|
| `cli/src/check/formal.ts` | fits: classify is a pure function of one finished run and the declared violation signal | none: the outcome is a pure function of one run; the timer/close/error race has a done guard and nothing a model adds; the real gap (timeout sends SIGTERM only) is liveness under a child that ignores TERM, shown by a direct repro below |
| `cli/src/check/index.ts` | none: a five-case dispatch switch that lazy-imports a module, no input space | none: no state |
| `cli/src/check/panel.ts` | fits: pyLoads(pyDumps(v)) must round-trip every Python-shaped value | none: a byte-parity port of pure Python functions, no state or concurrency |
| `cli/src/check/proof.ts` | none: parse is unexported getopts glue already pinned by proof.test.ts; the rest spawns sh per command, so its inputs are processes, not values | none: no state beyond one child process |
| `cli/src/check/risk.ts` | fits: a version-only package.json change is exempt iff it bumps to a strictly later semver | none: the facts are a pure function of one git diff, no state machine |
| `cli/src/check/worktree.ts` | none: create and remove are git and chmod side effects; the one pure part is a path-shape regex pinned by worktree.test.ts | none: git owns the worktree list, the code owns no state |
| `cli/src/cli-installer.ts` | none: it parses process.argv and calls process.exit when imported, so no check can load it; its logic is argument dispatch to the installer modules checked elsewhere | none: argument dispatch, no state; nothing to extract but a switch on argv |
| `cli/src/cli.ts` | none: the entry point; it dispatches argv[2] to a lazily imported module and sets the exit code | none: top-level dynamic imports and process exits |
| `cli/src/git/group.ts` | fits: groupLines and kindOf are pure over the staged list | none: no state to explore; the rule is one pure call per stage, which fast-check samples on the real code |
| `cli/src/git/index.ts` | none: argv dispatch to a lazily imported module; no rule of its own to check | none: a two-way dispatcher, no state |
| `cli/src/git/scan.ts` | none: every exported function spawns git or xargs on a real index; the one pure rule (RISKY_FILE) is not exported | none: the code is process calls (spawnSync of git and xargs), which TLA-ts cannot run |
| `cli/src/installer/check.ts` | none: a read-only byte and heading comparison against embedded docs; its only law, equal bytes report no drift, is one example (tests/unit/installer covers the drift cases) | none: read-only; no state or transition to explore |
| `cli/src/installer/ci-template.ts` | none: the install and uninstall operations are covered end to end by the installer-uninstall round trip (the CI template is in its generator) | fits: ciTemplateInstallOperations and ciTemplateUninstallOperations extract unchanged against stubbed disk, ledger and base |
| `cli/src/installer/consumer.ts` | fits: the .gitattributes line goes in and out byte for byte through the real transaction engine, and every written hook is recognised | none: the code is git and file-system I/O end to end; an extracted copy would be all stubs |
| `cli/src/installer/install.ts` | fits: install is idempotent and composes with uninstall over generated repositories | none: installProject is one transaction plan with git and file-system reads at every step; an extracted copy would stub them all |
| `cli/src/installer/legacy.ts` | fits: migrateAgentsText and migrateGitignore are pure rewrites with exact-bytes and idempotence laws | none: the sequences assertMigratable refuses (an old binary after migration, a half-applied rollback, a held lock) end in a refusal before any write; each is a file-system predicate over one snapshot, covered by tests/unit/installer/legacy.test.ts, and a model would restate the predicate; and relocateOperations is a list map over real directory reads an extracted copy would stub |
| `cli/src/installer/manifest.ts` | fits: a JSON codec with a round-trip and canonical-order law, plus refusal of any garbage | none: a single call with no state between calls; nothing for a model to step through |
| `cli/src/installer/ownership.ts` | fits: the ledger is a keyed map with a first-wins record and a foreign-line-preserving codec, checked against a Map model | none: the class keeps its state in private fields; TLA-ts would re-model the Map the fast-check model already gives |
| `cli/src/installer/paths.ts` | fits: the original-file naming must be injective and its names disjoint across the managed set | none: a single call with no state between calls; nothing for a model to step through |
| `cli/src/installer/registry.ts` | fits: register/unregister behave as a set of real paths, symlinks and the pre-rename registry included | none: the logic is a set over a file; TLA-ts would re-model the set |
| `cli/src/installer/retirement.ts` | fits: planRetirement is a decision table over disk bytes, base hash, ledger row and saved original, with a safety law | none: a single planning pass; the cases are combinations of 48 states per path, not transitions, and fast-check samples them; reads the file system at each step |
| `cli/src/installer/uninstall.ts` | fits: install → uninstall is a byte-level round trip over generated repositories | none: uninstallProject reads git, the ledger and the disk in one pass; an extracted copy would stub every input |
| `cli/src/installer/update.ts` | fits: update after install is a no-op, and a hand-edited AGENTS.md block is refused with nothing written | none: updateProject is one transaction plan over git and the file system; an extracted copy would stub every input |
| `cli/src/paths/index.ts` | fits: oracle-free glob laws and pathLists against a reference line parser | none: glob matching is a string function and TLA+ strings are opaque sequences, nothing gained over generated input |
| `cli/src/plan/baseline.ts` | fits: appendToLog is a pure text transform with an exactly-once contract | none: pure text transform, no state machine |
| `cli/src/plan/block.ts` | fits: parseBlock and serializeBlock are pure, so a canonical block round-trips and both end readers agree; so does one with a contract and answers | none: a line grammar, not a state machine |
| `cli/src/plan/gitread.ts` | fits: the git binary is an exact oracle for mergeBase, readAt and resolve on generated repositories | none: git is the oracle; a model would only restate paint-down |
| `cli/src/plan/guard.ts` | fits: proofIsTrivial (R7) and raiseLane (R6) are pure and have a reference or monotone contract | fits: the repeat/supersede rule is a small state machine over proof sets and v lines, checked exhaustively as a hand model |
| `cli/src/plan/index.ts` | none: CLI dispatch glue; its properties belong to the verbs and guard it calls | none: no state of its own |
| `cli/src/plan/merge.ts` | fits: mergeBlocks is a pure block union over parsed records | fits: the "Block union (pure)" section extracts and checks unchanged |
| `cli/src/plan/migrate.ts` | fits: planMigration is a pure one-shot transform whose output the block parser and baseFromLog can check | none: one-shot text transform, no state |
| `cli/src/plan/model.ts` | fits: readBody is a pure scan, so each entry can be checked against the line it cites; the contract hash is a pure function of until, roles and the Goal | none: a reader, no state; phaseDone is modelled in plan-guard |
| `cli/src/plan/policy.ts` | none: a strict parser, list differences and an option reader; a property would restate each rule, and policy.test.ts holds an allowed and a refused case per rule | none: no state |
| `cli/src/plan/refuse.ts` | fits: fit() clips a refusal to a 160-byte line, a byte bound a generator can push | none: formatting only, no state |
| `cli/src/plan/select.ts` | none: about 40 lines of three-branch flag and plan selection; a property would only restate it, and the unit tests cover it | none: no state |
| `cli/src/plan/trailer.ts` | fits: prepareMessage and checkMessage are pure string functions with an idempotence contract; trailerPhase names a commit from two blocks | none: pure string functions; phaseDone is modelled in plan-guard |
| `cli/src/plan/types.ts` | none: types and constants only | none: no logic |
| `cli/src/plan/verbs.ts` | fits: runVerbWith takes injectable deps, so verb sequences run on a temp plan | fits: the block-state helpers and nextLine extract as pure functions |
| `cli/src/pr/index.ts` | none: argv dispatch to a lazily imported module; no rule of its own to check | none: a one-command dispatcher, no state |
| `cli/src/pr/state.ts` | fits: rollup, jqCompare, stateRow and formatRow are pure over one gh payload | none: stateless, and jqCompare needs Buffer.compare, which TLA-ts does not load; fast-check covers the fold on the real code |
| `cli/src/projection/documents.ts` | fits: applyAgentsBlock and ensureLines are pure string transforms that install and update call | none: stateless string transforms, and the module loads .md text imports and node:crypto at top level; fast-check covers update-twice on the real code |
| `cli/src/routes.ts` | none: a constant list of three route names | none: a constant, no rule |
| `cli/src/runtime/cli.ts` | none: argv parsing and printing over detect(), which runtime-detect checks | none: no state; writes to process.stdout |
| `cli/src/runtime/detect.ts` | fits: detect is pure over an env map and the profile list | fits: matches, pick and detect extract cleanly; the env domain is small and finite |
| `cli/src/runtime/profile.ts` | fits: parseProfiles is a pure validator over JSON | none: a validator over unbounded JSON input with no state machine; fast-check samples valid and defective files on the real code |
| `cli/src/runtime/runtimes.json` | none: data, no logic; parseProfiles validates it at load (runtime-profile) and the runtime-detect fast-check runs on it | none: data, no logic |
| `cli/src/transaction/plan.ts` | fits: real op lists run in a temp dir, so rollback can be checked file by file | fits: the mkdir mutation lock, its crash and its takeover are a three-process mutual-exclusion model |
| `cli/src/types.d.ts` | none: an ambient module declaration for .md imports, no runtime code | none: no runtime code |

## Results

| file | tool | coverage | runtime | ci | bugs |
|---|---|---|---|---|---|
| `cli/src/check/formal.ts` | fast-check | real code, sampled 1000 runs: classify agrees with FORMAL_HELP's five-rule table, no violation without a declared signal, every outcome reached | 0.4s | yes | term-only-timeout (fixed) |
| `cli/src/check/panel.ts` | fast-check | real code, sampled 1000 runs: round-trip of null, bool, int, float (integral, -0.0, NaN, infinities), binary strings with lone surrogates, lists, ordered dicts | 0.3s | yes | none |
| `cli/src/check/risk.ts` | fast-check | real code, sampled 40 runs (one temp git repo each): exempt iff SemVer 2.0.0 precedence goes up, build metadata ignored | 1.2s | yes | glob-exit-3 (fixed) |
| `cli/src/git/group.ts` | fast-check | real code, sampled 200 stages of up to 12 paths: order-free, one sorted line per file, deps by basename, a test follows its staged source, non-vacuous | 0.17s | yes | none |
| `cli/src/installer/ci-template.ts` | tla-ts | extracted real code with stubs, exhaustive to 4 steps over install/uninstall/old install/edit, 30 states: never touches foreign bytes, removes its own unchanged template | 2.5s | yes | none |
| `cli/src/installer/consumer.ts` | fast-check | real code and real file system (executeTransaction), sampled 60 runs x 4 properties: round trip, keeps edits, hooks recognised, non-vacuous | 0.09s | yes | none |
| `cli/src/installer/install.ts` | fast-check | real code and real file system, sampled 30 runs x 3 properties (git and not): idempotent, install twice then uninstall, non-vacuous | 1.2s | yes | none |
| `cli/src/installer/legacy.ts` | fast-check | real code, sampled 200 runs x 4 properties over marker-like fragments: markers swapped byte for byte, idempotent, gitignore re-keyed with other lines kept, non-vacuous | 0.04s | yes | none |
| `cli/src/installer/manifest.ts` | fast-check | real code, sampled 200 runs x 5 properties: round trip, canonical bytes, refuses with ManifestError only, refuses null, non-vacuous | 0.04s | yes | null-manifest (fixed) |
| `cli/src/installer/ownership.ts` | fast-check | real code, sampled 200 runs x 4 properties, 8-op sequences over 15 keys and foreign lines: matches the model, serialize → parse, untouched bytes, non-vacuous | 0.04s | yes | none |
| `cli/src/installer/paths.ts` | fast-check | real code, sampled 200 runs x 7 properties over 6-token paths: injective, escapes, first name is safePath, disjoint on the managed shape, disjoint or refused on any path, the managed set passes the guard, non-vacuous | 0.04s | yes | legacy-name (latent; refused since pilot-fixes) |
| `cli/src/installer/registry.ts` | fast-check | real code and real file system, sampled 100 runs x 2 properties, 8-op sequences over 3 repos and their symlinks: matches the set, non-vacuous | 0.4s | yes | registry-race (fixed, below) |
| `cli/src/installer/retirement.ts` | fast-check | real code and real file system, sampled 200 runs x 3 properties over two retired paths x 48 states each: removes or restores only unchanged files, settles every path, non-vacuous | 0.16s | yes | none |
| `cli/src/installer/uninstall.ts` | fast-check | real code and real file system, sampled 30 runs x 9 properties (git and not): roundtrip.fc.ts (roundTrip, keepsEdits, gitignoreBytes, emptyAgents, non-vacuous), preserved.fc.ts (preserved over up to 7 commands, non-vacuous), edits.fc.ts (originalSurvivesEdits over up to 8 commands, edits and deletions, non-vacuous) | 15.5s | yes | gitignore-bytes, empty-agents (both fixed), update-uninstalled (open) |
| `cli/src/installer/update.ts` | fast-check | real code and real file system, sampled 30 runs x 3 properties (git and not): no-op after install, refuses an edited block, non-vacuous | 0.8s | yes | update-uninstalled (open) |
| `cli/src/paths/index.ts` | fast-check | real code, sampled 2000 runs over a 16-character glob alphabet: an escaped path matches itself and only itself (case-sensitive), `*` matches all, `dir/*` iff the path starts with `dir/`, pathLists matches a reference parser | 0.1s | yes | none |
| `cli/src/plan/baseline.ts` | fast-check | real code, sampled 200 runs over plans with one `## Log`: exactlyOnce, non-vacuous | 0.05s | yes | two-logs (fixed) |
| `cli/src/plan/block.ts` | fast-check | real code, sampled 300 runs: roundTrip (parse∘serialize, end, blockEnd), newerRefused (versions 2-99 are unsupported), non-vacuous; contract.fc.ts: roundTrip with until, roles and answers, with and without phases, non-vacuous; 3 mutants caught | 2.2s | yes | none |
| `cli/src/plan/gitread.ts` | fast-check | real code against git, sampled 4 seeded 20-commit DAGs x 40 pairs, loose and after repack (packs, deltas): agreesWithGit, non-vacuous (fast path answers most reads) | 1.1s | yes | none |
| `cli/src/plan/guard.ts` | fast-check | real code, sampled 500 runs: R7 sound and complete against a sh evaluator (trivial.fc.ts), R6 monotone and AGENTS.md never exempt (lane.fc.ts), non-vacuous | 0.17s | yes | r7-gap (fixed) |
| `cli/src/plan/guard.ts` | tla-ts | hand model of repeatRefusal and phaseDone, one phase, one branch, exhaustive over hashes {0,1,2}, at most 5 sets and 4 v lines, 1571 states | 0.4s | yes | none |
| `cli/src/plan/merge.ts` | fast-check | real code, sampled 200 runs: commutative, union, canonical, idempotent, non-vacuous | 0.2s | yes | refusal-order (fixed) |
| `cli/src/plan/merge.ts` | tla-ts | extracted real code (types as any), exhaustive over a 3-record pool, 2048 states: commutative, idempotent | 6.2s | yes | none |
| `cli/src/plan/migrate.ts` | fast-check | real code, sampled 200 old-shape plans (1-3 phases, 0-3 baselines on one SHA): migrates (parses, keeps body, p set per phase, base = baseFromLog), non-vacuous | 0.11s | yes | none |
| `cli/src/plan/model.ts` | fast-check | real code, sampled 200 bodies of 8 to 24 lines: entriesMatchLines (every entry of every exact section, at its line), non-vacuous; hash.fc.ts, 300 runs: one changed byte of until, roles or the Goal moves the hash or is malformed, another until or role moves it, non-vacuous; 4 mutants caught | 0.3s | yes | none |
| `cli/src/plan/refuse.ts` | fast-check | real code, sampled 200 BMP-only rules up to 200 units through REFUSALS.blockMalformed: oneLineFits, non-vacuous | 0.05s | yes | split-surrogate (fixed) |
| `cli/src/plan/trailer.ts` | fast-check | real code, sampled 1000 runs: idempotent, satisfiesCheck, non-vacuous; names.fc.ts, 300 runs: an answer names its ask, no phases name goal, planning names the first phase; 3 mutants caught | 0.4s | yes | none |
| `cli/src/plan/verbs.ts` | fast-check | real code, sampled 100 scenarios of 1-14 verbs: refusals keep bytes, one record per accept, close, abandon and gate guards, next line is accepted | 0.1s | yes | none |
| `cli/src/plan/verbs.ts` | tla-ts | extracted real code, proofSetHash without sha256, exhaustive to 2 appended records, 1086 states: nextLine suggests only acceptable close, gate and unblock, and none once the plan ended | 4.0s | yes | none |
| `cli/src/pr/state.ts` | fast-check | real code, sampled 200 runs: latest run wins per check (ties to the later entry), jqCompare is a total order, 7-cell rows, one-line ERROR rows, non-vacuous | 0.17s | yes | none |
| `cli/src/projection/documents.ts` | fast-check | real code, sampled 200 runs over well-formed AGENTS.md files and over files with markers anywhere: apply is idempotent, keeps the text outside the block, refuses exactly an orphan BEGIN and is idempotent otherwise, ensureLines adds each line once, non-vacuous | 0.2s | yes | orphan-begin (fixed) |
| `cli/src/runtime/detect.ts` | fast-check | real code over the real runtimes.json, sampled 200 environments: first match wins per axis, an override wins or is refused, matched is exact, non-vacuous | 0.12s | yes | none |
| `cli/src/runtime/detect.ts` | tla-ts | extracted real code with stubs (DetectError declared, a 3-profile list in place of runtimes.json), exhaustive over 5 env markers, 432 states: first match wins, override wins or is refused, matched is exact | 1.25s | yes | none |
| `cli/src/runtime/profile.ts` | fast-check | real code, sampled 200 runs: valid files parse unchanged from object and text, each of 7 single defects and bad roots are refused, non-vacuous | 0.29s | yes | none |
| `cli/src/transaction/plan.ts` | fast-check | real code, sampled 200 runs of 0-5 ops (write, remove, mkdir, copy, rename) over a 5-path tree: a failed plan without reported rollback failures leaves the same files, bytes and directories, and `f` with `f/` in one plan is refused | 0.6s | yes | rollback-dirs, trailing-slash (both fixed, below) |
| `cli/src/transaction/plan.ts` | tla-ts | hand model, exhaustive over three processes with crash and takeover, 221 states: mutual exclusion, a live holder keeps its lock, no process is refused by a dead holder | 0.5s | yes | orphan-lock (fixed, below) |
