---
name: deslop
description: "Clean slop out of the lines the current diff added: narrating comments, dead checks, type-silencing casts, needless nesting. Behavior stays the same. Use for \"deslop\", \"clean the diff\"."
argument-hint: "[base ref, or files to limit it to]"
metadata:
  version: "1.0.0"
---
# Deslop: Clean the Diff
Remove what the change did not need. This is a cleanup of lines already written, not a review and not a refactor.

- Done when: no slop is left in the lines the diff added, no other line changed, and the checks that passed before still pass.
- Writes: only files in the diff. No plan, commit or comment on a PR.
- Alone: call no other skill and spawn no agent.

## Process
1. **Fix the scope.** Base = the ref the user names, else the merge base with the remote's default branch (`origin/<name>`). The scope is the added lines of `git diff --no-color --no-ext-diff -U0 <base>`, which includes uncommitted work, plus every line of a new untracked file. Lines only moved or renamed from elsewhere are out of scope. Nothing added → say so and stop. Leave generated, vendored and lock files alone.
2. **Save the start.** Outside the repository, keep a copy of the scoped files (`cp -p`), the line numbers in scope, and the output of `git status --porcelain`. Run the tests, types and lint that cover these files and note what passes. No check covers them → change comments only.
3. **Read each file whole, then clean the added lines.** The file's own style decides what fits.
   - **Checks:** a guard, fallback or `try/catch` for a case its callers and types already rule out. Read the callers first.
   - **Casts:** `any`, a cast or a non-null mark that only silences the type checker. Remove it, or give the real type when that is a small edit. One that hides a value that can be null or another type stays, and is reported.
   - **Nesting:** a branch that an early return flattens; an `else` after a return. Keep each condition as written, or negate the whole of it: `x > 0` and `x <= 0` are both false for `NaN`, and tests rarely say so.
   - **Odd ones out:** a pattern, helper or name style the rest of the file does not use, where the file has its own way. Never rename an exported name.
   - **Comments:** narration of the next line, banners, commented-out code, notes about the edit itself ("now uses", "fixed").
4. **Keep**, even when it looks like slop: license headers, docs of a public API, a comment on a constraint from outside this code (a platform, vendor, protocol or dependency), a link that explains a constraint, tool directives (`eslint-disable`, `@ts-expect-error`, `# noqa`, `shellcheck`, `prettier-ignore`), and any line on trust boundaries: input, network, files, permissions.
5. **Prove it.** Rerun the checks of step 2: what passed must pass. Then run `git diff --no-index --no-color --no-ext-diff -U0 <copy> <file>` for each scoped file. Each `-` line must be a line in scope, a hunk that only inserts must sit between two lines in scope, and no mode may change. `git status --porcelain` must list no path it did not list before. Anything else is outside the scope: put it back. A check that turns red → restore that edit from the copy; do not repair the code around it.

Not sure an edit keeps the behavior, or a comment states a reason you cannot find in the code → leave the line and report it. A bug you notice is reported, never fixed here.

## Output
- **Removed** — one line per file: what went, by kind.
- **Left** — lines you doubted, with file and line and why. Omit when none.
- **Checks** — each command with its result before and after.

Defer to: `check` (is the change right), `hunt` (a bug you noticed), `technical-writing` (prose).
