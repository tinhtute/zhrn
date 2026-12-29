# Create
Steps 1 and 2 are read-only. Nothing is written in the repository before the OK in step 3.

## 1. Pick the area
1. Name the domain: lowercase letters, digits and `-`. Find its globs with `git ls-files`.
2. List its promises: what a user loses when the code is wrong. Cite the spec, test, doc or owner's word for each. Take the three that cost most.
3. Sort each promise:

| The promise is about | Write |
|---|---|
| a value in, a value out: round trip, idempotence, nothing lost, refusal of bad input | property tests |
| state, order, retry or concurrency: at most once, no lost update, no step before its approval | property tests and a model |

## 2. Check the tools
- `zstack-cli check formal --help` works. The policy file is version 2, which releases up to 0.49.0 refuse.
- The property-test library: reuse the one the repository has. Else propose one: fast-check (TypeScript), Hypothesis (Python), proptest (Rust), rapid (Go), or the usual one for the language. Read its licence in the package itself, not from memory.
- For a model: `bunx` runs, and TLA-ts's licence is read.

## 3. Ask once
Show the owner the domain, its globs, the promises, the files to write, any new dependency with its licence, and the branch name. An OK covers this repository and this list. No answer → stop with the proposal. After the OK, create the branch.

## 4. Write the property tests
- Import the real code. Never copy it into the test.
- Fix the seed and the run count, so a pass repeats.
- Count how many inputs reach the interesting outcome, and fail when none do.
- Exit codes: give a violation a code of its own, apart from a crash or a parse error. A runner that shares one code needs a line of output that only a violation prints.
- Broken variant: the same properties on a copy of the real source with one replacement, made at run time in a temp directory. Fail when the text to replace does not occur exactly once.

## 5. Write the model, if any
**TypeScript repository:** TLA-ts checks the file itself. Each module-level `let` is state, each exported function is an action, and each exported function without arguments that returns a boolean is an invariant. Add an invariant to the module only when it reads well there. A file whose imports it cannot load, or whose state is in a class, a database or async code, is out of its reach: keep the property tests and list the gap under Limits.

**Any other language:** write `<name>.tla` and `<name>.cfg` (`INIT`, `NEXT`, `INVARIANT`) in the checks directory. The header names the source functions it restates, says it is hand-written, and holds one line `Restates by hand: <source path>` per file.

For both:
- Bound the state space so the run ends in seconds, and state the bound.
- The checker writes trace files beside its input, so copy the input to a temp directory and run there:
  ```bash
  zstack-cli check formal --expect pass -- bash -c 'd=$(mktemp -d) && cp <dir>/<name>.tla <dir>/<name>.cfg "$d" && cd "$d" && bunx --bun tla@0.0.23 <name>.tla'
  ```
- Exit 0 is a pass and 12 is a violation. Read the first pass in full: it says `No error has been found` and lists more than one state. One state means nothing moved.
- Broken variant: the model with one guard removed (`<name>_broken`), or for TypeScript a copy of the real file with one replacement. Wrap it with `--expect violation --violation-exit 12`.
- For a hand-written model, the check that runs it also names what the model restates: `zstack-cli check formal --source <path> --synced <sha256> --expect pass -- <cmd>`, with `--source` once per file. Run it with 64 zeros first; it prints the digest. Once a source changes, the check is stale and fails until someone compares the model again.
- Write the property test on the real code for the same promise. Without it, drop the model.

## 6. Write the records
**Policy entry**, added to `domains` in `.monows/proof-policy.json` (create the file as `{"version":2,"domains":[…]}`):
```json
{"name":"<domain>","globs":["<glob>"],"class":"property","checks":["zstack-cli check formal --expect pass -- <cmd>","zstack-cli check formal --expect violation --violation-exit <n> -- <cmd>"]}
```
- `class`: `property`, or `model` when a model is among the checks.
- `checks`: whole commands, run from the repository root, plain ASCII. `zstack-cli plan guard --range` runs each one again on every range that touches the domain, all touched domains together within 300 s, and a changed command needs the owner's line, so keep them fast, short and stable; a long one goes in a script in the checks directory. CI needs the checker installed before that step.
- `globs`: the source, the check files and every script a check calls: a change to a file outside them runs no check. A submodule changes as one path, so only a glob `<submodule>/**` or one above it covers it.

**Rule file** `.claude/rules/<domain>.md`: frontmatter `paths:` with the same globs, then the same commands in a block, and the path of the verify skill.

**Verify skill** `.claude/skills/verify-<domain>/SKILL.md`:
- frontmatter `name`, a `description` under 200 characters, `metadata.version: "0.1.0"` and `metadata.internal: "true"`;
- a first line that says it is a formal verify skill and does not launch the app;
- the globs and the commands, as in the policy entry;
- a table of promise, check, and reach: real code or model, sampled or exhaustive, and the bound;
- Limits: what no check covers, and each hand-written model by name, with the words "compare it with the code before you change its digest";
- what to do when a check fails, starting with the choice between wrong code and a changed promise.

## 7. Prove it
1. Run every command of the entry. Record exit code and time.
2. Copy the repository to a scratch directory. The pass check passes there. Break one promise in the copied source, not in the checks, confirm the file changed, and run the pass check again: it must fail on that promise. If it passes, the check does not protect the promise: go back to step 4.
3. Compare the globs and commands of the three records. They are equal.
4. `git status` shows only the four outputs.

## 8. Commit and hand over
Commit on the branch. In a repository with a `zstack-cli` plan, a new or changed policy file raises the plan to `high-risk`. The entry binds changes that start after it is on the default branch.

Report the promises covered, each command with its exit code and time, the broken promise and how it was caught, what is not covered, and any bug found.
