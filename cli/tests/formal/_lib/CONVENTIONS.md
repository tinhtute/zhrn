# Formal checks: conventions

This file is for whoever adds checks under `cli/tests/formal/` (plan `formal-gate`, wave-2 triage). The pilot modules `plan-merge/` and `plan-verbs/` follow it, so copy from them.

## Layout

There is one directory per checked module, named after the source path with dashes: `cli/src/plan/merge.ts` → `plan-merge/`. Shared code lives in `_lib/`. The script never runs anything in `_lib/` as a check.

```
cli/tests/formal/
  _lib/                  shared helpers, the report check, this file
  plan-merge/
    merge.props.ts       fast-check properties, shared by the pass and broken runners
    merge.fc.ts          fast-check, pass
    merge_broken.fc.ts   fast-check, broken
    merge.qnt            Quint, pass
    merge_broken.qnt     Quint, broken
    merge.tlats          TLA-ts, pass
    merge_broken.tlats   TLA-ts, broken
    TRIAGE.md            the module's triage fragment (see below)
```

## Names: pass and broken

- A check file is `<stem>.<ext>`, and its broken variant is `<stem>_broken.<ext>` in the same directory.
- The `_broken` suffix sets what the check expects: a broken file must report a violation, and any other file must pass.
- Each pass check needs its broken sibling, and each broken check needs its pass sibling. If one is missing, the script fails.
- A broken variant changes one thing, either the real code (a mutation) or the model. The thing it breaks must be what the pass check's property or invariant protects. In its header comment, say which property must fail.
- A file with any other extension (`*.props.ts`, `*.md`, fixtures) is not a check.

## Tools

The pilot uses only cli devDependencies: `fast-check`, `@informalsystems/quint` and `tla`. It runs under `bun --bun`, with no JVM and no network.

### fast-check: `*.fc.ts` (real code, sampled)

- Put the properties in `<stem>.props.ts`. Export a function that takes the module, `(m: typeof Module) => Record<string, Prop>`, so the pass and broken runners check the same properties.
- The pass runner imports the real module: `await main(() => props(Module))` (from `_lib/fc.ts`).
- The broken runner loads a mutated copy: `const m = await mutant<typeof Module>('src/x/y.ts', [['from', 'to']])` (from `_lib/mutant.ts`). Each `from` must occur exactly once in the source, or the check fails with a spec error.
- The script runs it as `cd cli && bun --bun tests/formal/<module>/<file>`.
- Exit codes: 0 pass, 10 violation (it also prints `[violation] <property>`), 40 spec error. Any other code is a harness error.
- `FC_SEED` (default 20261221) and `FC_RUNS` (default 200) fix the run. The second argument of `main` lowers the run count for slow properties.
- Import fast-check by named exports only (`import { assert, property } from 'fast-check'`). In v5 a failure is an `assert` throw.
- Add a non-vacuity property that counts how many inputs reach the interesting outcomes, as `nonVacuous` does in `plan-merge`.

`bun test` runs these files only if you name them for it. It discovers only `*.test.*`, `*_test.*`, `*.spec.*` and `*_spec.*`, so `*.fc.ts` stays out of the default suite. That matters most for `*_broken.fc.ts`, which must fail. `bun run typecheck` still covers every `.ts` file under `tests/`.

### Quint: `*.qnt` (hand model, simulated)

- A hand model of the module's rules. It is not the real code.
- Fixed names: `init` (the initial action), `step` (the step action) and `inv` (the invariant). Do not name an action `next`, and do not redefine any other Quint built-in such as `keys` or `union`, because that is parse error QNT101.
- Put the run size in the pass file: `// @quint --max-samples=2000 --max-steps=12`.
- The broken file holds only directives: `// @base <stem>.qnt` and `// @mutate ["from", "to"]` (a JSON pair; `from` must occur once in the base text).
- The script assembles the model into a temp dir with `bun --bun _lib/assemble.ts <file> <dir>`, then runs `quint run --backend=typescript --init=init --step=step --invariant=inv --seed=$FORMAL_SEED <@quint flags> <file>`.
- `--backend=typescript` is pinned because the default Rust backend downloads a binary.
- Exit codes: 0 pass; 1 with `[violation]` in the output is a violation. Exit 1 without `[violation]` is a parse or spec error, so the script matches the text.
- To check that a model is not vacuous, run it once with a witness invariant that must fail, such as `--invariant='not(closed)'`.

### TLA-ts: `*.tlats` (extracted real code, exhaustive) or `*.tla` + `*.cfg` (hand spec)

- TLA-ts model-checks a TypeScript file:
  - each module-level `let` is a state variable;
  - each exported function is an action, and literal-union parameters set its domain;
  - each exported zero-argument function that returns a boolean is an invariant.
- It cannot import zhrn modules, because their imports have no `.ts` extension and use `node:*`. A `.tlats` file therefore pulls the real code in at assembly time:
  - `// @section <cli-rel-path> ["start", "end"]` takes the lines from the one line that starts with `start` up to the one that starts with `end`.
  - `// @decl <cli-rel-path> name1 name2` takes top-level declarations by name.
  - `// @any T1 T2` declares `type T = any` for the types the extracted code names.
  - The assembler strips `export` from extracted code, so only the harness's exports become actions and invariants. A marker that matches zero lines, or more than one, is a spec error (exit 40). This way a source change cannot silently empty a check.
- The rest of the file is the harness: state, actions and invariants.
  - Keep the state space small. `plan-verbs` stops at two appended records: 1086 states in about 4 s. Six records did not finish in 300 s.
  - Name every substitution in the header. For example, `plan-verbs` defines `proofSetHash` as the real `proofPayload` without the sha256 step, because `node:crypto` does not load.
- The `.tlats` extension keeps harness files out of `bun run typecheck` (they reference names that exist only after assembly). The output file is `<stem>.tla.ts`.
- The broken file is `// @base <stem>.tlats` plus `// @mutate [...]` lines. The mutation applies to the assembled text, so it can hit the real code.
- Exit codes: 0 with `No error has been found` is a pass, and 12 is a violation. 150 is a TLA+ parse error and 255 is a module-load error.
- TLA-ts writes `*_TTrace_*.tla` and `.bin` files into its cwd, so the script runs each check in its own temp dir. If you run it by hand, also use a temp dir.
- A hand `X.tla` needs its `X.cfg` beside it. The script copies both into the temp dir.
- The TLA-ts licence is MIT plus a clause about ML-training use and hosted sale. The pilot uses it only as a devDependency.

## Discovery

`scripts/ci/test-formal-pilot.sh` finds checks with this rule:

```
find cli/tests/formal -mindepth 2 -maxdepth 2 -type f \( -name '*.fc.ts' -o -name '*.qnt' -o -name '*.tlats' -o -name '*.tla' \) -not -path 'cli/tests/formal/_lib/*'
```

- To add a module, add a directory with paired files. Nothing else needs to be registered.
- The script prints one `PASS|FAIL|SKIP <tool> <module>/<file> expect=… got=… N.NNs` line per check, then the time per tool and the total.
- It fails on any mismatch, on a missing sibling, when it finds no checks, or when the total is over `FORMAL_BUDGET` (240 s). `FORMAL_CHECK_TIMEOUT` (120 s) caps each check.

## Local-only checks

To mark a check local-only, put `// @local-only <reason>` in it. A broken file inherits the line through `@base`; for a `.fc.ts` pair, write the line in both files.

The script prints `SKIP … local-only: <reason>` and runs the check only when `FORMAL_LOCAL=1`. The reason must name what CI cannot do, such as a run longer than the budget or a tool that needs a download. No pilot check is local-only: all twelve run in about 16 s.

## Triage fragments

Each wave-2 module writes `cli/tests/formal/<module>/TRIAGE.md`. The fragment holds the two tables of `.monows/research/tla-ts/README.md`, with only that module's rows:

```markdown
## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/plan/merge.ts` | fits: pure block union | fits: union rules | fits: mergeBlocks extracts cleanly |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/plan/merge.ts` | fast-check | real code, sampled 200 runs | 0.2s | yes | refusal-order (repro below) |
| `cli/src/plan/merge.ts` | quint | hand model, simulated 2000 x 8 steps | 1.2s | yes | none |
| `cli/src/plan/merge.ts` | tla-ts | extracted real code, exhaustive over 3 records | 6.2s | yes | none |
```

- Write the path in backticks and repo-relative, exactly as `git ls-files cli/src` prints it, with any extension, including `.json`.
- Each cell is `fits: <why>` or `none: <why>`.
- For every `fits` cell, add exactly one Results row with the same file and tool. A Results row for a `none` cell is an error.
- `ci` is `yes` or `local-only`.
- For `coverage`, name the kind: real code, extracted real code with stubs, or hand model. Also say whether it is sampled or exhaustive, and the bound.
- For `bugs`, write `none` or a short label, and give the repro below the table.

Check a fragment with `bash scripts/ci/test-formal-pilot.sh --check-report --fragment --readme cli/tests/formal/<module>/TRIAGE.md`. In T6, the lead joins the fragments into the README. Then `--check-report` with no other flag requires one row per file under `cli/src/`. `_lib/report.test.ts` (run by `bun test`) proves the check on the fixtures in `_lib/fixtures/report/`.

## Where `zhrn check formal` slots in

Wave 1 calls each tool directly and checks its exit code. Once `zhrn check formal` lands (classes T2), each tool command in `run_check` can move behind the wrapper unchanged. There is no shell after `--`, so the script still does the `cd` into a temp dir and the assembly.

| tool | pass | broken |
|------|------|--------|
| fast-check | `zhrn check formal --expect pass -- bun --bun <file>` | `zhrn check formal --expect violation --violation-exit 10 -- bun --bun <file>` |
| Quint | `zhrn check formal --expect pass -- bun --bun quint run --backend=typescript … <file>` | `… --expect violation --violation-match '\[violation\]' -- …` (exit 1 is shared with parse errors) |
| TLA-ts | `zhrn check formal --expect pass -- bun --bun tla <stem>.tla.ts` | `… --expect violation --violation-exit 12 -- …` |

The wrapper's exit codes match the ones used here: 0 pass, 10 violation, 20 inconclusive, 30 tool missing, 40 spec error, 2 usage.
