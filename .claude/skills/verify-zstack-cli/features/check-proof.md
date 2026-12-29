# check proof

## Sub-features
- `zstack-cli check proof [-t SECONDS] -- <cmd>...`: runs each command with `sh -c` and a per-command timeout (default 300 s), and prints PASS/FAIL with the output indented.

## How to get to it (user POV)
Before writing a Validation entry, the check stage re-runs the plan's proof commands through it. Only a fully passing run may be cited.

## Driving it with zstack-cli
```bash
zstack-cli check proof -t 10 -- true 'echo proof-ran'   # rc 0; "✅ 2 proof command(s) passed — safe to cite in a Validation entry."
zstack-cli check proof -t 10 -- true 'exit 4'           # rc 1; "❌ FAIL (exit 4)" / "❌ 1 of 2 proof command(s) failed — do not write an APPROVED entry citing these."
```

## Gotchas
- Every command runs even after a failure. The exit code is 1 if any one failed.
- Output goes to stdout, decorated with emoji. Grep fixed substrings such as `FAIL (exit 4)`.
