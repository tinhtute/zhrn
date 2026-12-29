# plan baseline

## Sub-features
- `zstack-cli plan baseline [--plan <slug>] [-- <cmd>...]`: runs each command at HEAD and appends `- <UTC> — <phase> — decision — baseline: <sha> <cmd> rc=<n>` to the plan's `## Log`.
- Without `-- <cmd>`, it runs the `## Gate Commands` bash block of `AGENTS.md`.
- `--list`: prints those commands without running them.

## How to get to it (user POV)
Before a phase changes code, the work stage (`work-full.md`) records which gates already pass or fail at the base. `zstack-cli plan base` later derives the block `base:` from these lines.

## Driving it with zstack-cli
```bash
zstack-cli plan baseline --plan demo              # rc 2; stderr "baseline: no gate commands found" (the installed AGENTS.md has none)
printf '\n## Log\n' >> .monows/plans/active/demo.md
zstack-cli plan baseline --plan demo -- true 'exit 3'   # rc 0; stderr "🧪 baseline: exit 3" / "   rc=3"
grep -c 'decision — baseline: [0-9a-f]\{40\} exit 3 rc=3$' .monows/plans/active/demo.md   # "1"
```

## Gotchas
- It exits 0 when a baseline command fails. The failure is recorded as `rc=3` in the Log, so assert on the Log line, not on the exit code.
- `plan new` writes no `## Log` heading. Without one, baseline exits 2 with `baseline: <plan> has no ## Log section`.
- Only the block is append-only. A Log line appended after `close:` still passes `plan guard --staged` (rc 0).
