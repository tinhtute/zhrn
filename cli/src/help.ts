// The long help texts of src/commands.ts; usage lines and flags are added there by effect/cli.

export const RISK = `Print the mechanical facts behind check-risk.md § Checks as one JSON object.

Run inside the repository. Diffs "<base>...<head>" (merge base to <head>) and prints:
  {"counted_lines": N, "excluded_lines": N, "excluded_paths": [...],
   "always_review_hits": [...], "hits": [...],
   "test_changes": {"removed_files": [...], "skip_markers_added": [...],
                    "assertions_removed": [...], "assertions_changed": [...]},
   "ci_config_touched": bool, "manifest_or_lockfile_touched": bool}

Lines are added plus deleted from --numstat; a binary file counts 0. Binary means
git finds a NUL byte near the start of the content, unless <base>'s
.gitattributes or the user's core.attributesFile sets "diff" on the path; a
"-diff" in any .gitattributes hides nothing. The machine's own
.git/info/attributes and system gitattributes still apply. Renames are split
into delete plus add, so a moved file counts in full.
Excluded from counted_lines:
  docs        *.md, docs/** at any depth
  tests       tests/**, test/**, spec/**, __tests__/** at any depth; basename
              *_test.*, test_*.*, *.test.*, *_spec.*, *.spec.*, *Test.java
  generated   linguist-generated in <base>'s .gitattributes (never the PR's
              own copy); basename *.generated.*
  lockfiles   *.lock, package-lock.json, pnpm-lock.yaml, go.sum
always_review_hits: changed paths matching AGENTS.md itself, .monows/proof-policy.json
  (both never exempt) or a glob on a
  "- Always-review paths:" line of <base>:AGENTS.md (missing file or line: none).
Review-exempt paths: changed paths matching a glob on a "- Review-exempt
  paths:" line of <base>:AGENTS.md are left out of always_review_hits,
  ci_config_touched and manifest_or_lockfile_touched. Read from <base>, so a
  PR cannot exempt itself; AGENTS.md itself is never exempt. A package.json is
  left out only when the diff proves a version-only bump: the file stays a
  regular file of the same mode, only the top-level "version" line changes, and
  it goes from one semver to a later one. Any other change to it, and JSON that
  is invalid or repeats a key, is not exempt.
hits: the check-risk.md § Checks rows the facts trigger, in this order:
  "size" when counted_lines > 400; "always_review" when always_review_hits is
  non-empty or ci_config_touched or manifest_or_lockfile_touched is true;
  "tests" when any test_changes list is non-empty.
removed_files: test-pattern paths deleted outright (a rename is not a removal).
skip_markers_added: "path:line: text" for each added line outside docs that
  matches #[ignore, @skip, .skip(, pytest.mark.skip, t.Skip(, xit(, xdescribe(,
  or test/it/describe with .todo( .todoIf( .skipIf( .if( .failing( .failingIf(,
  plus trivial assertions on a literal true.
assertions_removed: "path: -N" for each file outside docs whose diff removes
  N more assertion or test-case lines than it adds; listed only when the whole
  diff removes more than it adds.
assertions_changed: "path: N" for each file outside docs whose diff both
  removes and adds assertion or test-case lines, N the smaller count.
ci_config_touched: .github/**, .gitlab-ci.yml, .circleci/**.
manifest_or_lockfile_touched: a lockfile above or a manifest basename.

These are facts, not a verdict. Exit codes: 0 facts printed; 2 usage error,
unknown ref, no merge base, git missing, a glob the matcher refuses, or a git diff or
file read that failed (no facts are printed; git older than 2.41 lacks --attr-source and always fails
here).`

export const PROOF = `Convenience proof runner for ## Validation entries.

NOT the guarantee. The pre-commit hook re-executes every proof command of a
newly added APPROVED/APPROVE_WITH_REQUESTS entry from staged bytes itself.
This command only lets an agent sanity-run the exact commands it is about to
cite, under identical semantics: \`sh -c\`, 5-minute timeout per command
(-t SECONDS overrides it; 0 disables it), exit 0 required. A command that
times out is sent SIGTERM, then SIGKILL 3 s later if it still runs, and is
reported as exit 124. SECONDS is a plain number (5, 2.5); anything else,
such as the suffixes GNU timeout takes (5s, 1m) or 1e3, is a usage error.

Exit codes: 0 all proofs pass; 1 at least one failed; 2 usage error.`

export const WORKTREE = `Create a detached, read-only worktree at <sha> and print its path.

<sha> creates $TMPDIR/verify-ro.XXXXXX/tree (TMPDIR defaults to /tmp), checks
<sha> out detached there and removes write permission from it. The siblings
<path>/../target and <path>/../tmp stay writable, outside the tree, for
tool-specific build output and TMPDIR.
--remove <path> undoes it: restores write access, removes the worktree and
its verify-ro.* directory. It refuses any path that is not a verify-ro.*/tree
linked git worktree rooted exactly at <path>. It does not check who made it: a
hand-made worktree in that layout is removed too, with every file beside it.
Enforcement: filesystem permissions. A non-root process cannot write inside; root can.

Exit codes: 0 done; 1 unknown commit or not a linked worktree at <path>;
2 usage error or a path outside the verify-ro.*/tree layout; a failing git or
chmod step exits with its own code.`

export const PANEL = `Merge multi-model panel reports per the interrogate skill's references/panel.md.`

export const SCAN = `Scan the staged files for secrets and risky filenames. Prints file:line, never the value.

Exit codes: 0 clean; 1 a hit; 2 usage error or not a git repository; 3 the scan could not run;
141 the reader closed stdout early.`

export const STATE = `Print one tab-separated row per pull request:
  NUMBER STATE HEAD_SHA PASS FAIL PENDING UPDATED_AT   (or ARG ERROR MESSAGE)
Each check counts once, by its latest run.

Exit codes: 0 every row printed; 1 any ERROR row; 2 usage error.`

export const MAY_MERGE = `Print the head's commit id when an agent may merge the pull request without the owner's label:
at that head an independent full verdict, green CI, app verify and formal checks.

Exit codes: 0 may merge; 1 refused, one line per missing check; 2 usage error.`

export const DETECT = `Detect the agent host (t3, claude-code, codex, pi) and terminal (rex, herdr) from
environment markers and print the matched profiles' operations from runtimes.json.
Inner hosts win when markers nest; ZHRN_HOST or ZHRN_TERMINAL names a profile to force one.
Set them per command, never export them: every worker inherits an exported value.

Exit codes: 0 ok (nothing matched is not an error); 2 usage error; 3 internal error.`
