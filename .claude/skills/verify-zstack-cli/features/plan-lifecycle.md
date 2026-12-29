# plan new → gate → close

## Sub-features
- `zstack-cli plan new <slug> --lane tiny|normal|high-risk --phase <p> --classes <c,...> --proof '<cmd>'`: writes `.monows/plans/active/<slug>.md` with a block (`base:`, `phase:`, `p:` lines).
- `zstack-cli plan next` / `status`: the next transition and a one-line-per-phase summary.
- `zstack-cli plan gate <phase> --verdict … --mode … --judge … --judge-model <id>`: appends a `v:` line.
- `zstack-cli plan close`: appends `close: <sha>`.
- With a run contract the plan starts as a draft: `zstack-cli plan new <slug> --lane <lane>`, then `lock`, then `new <slug> --phase …`; `answer` and `may-deploy` follow (`cli/docs/CONTRACT.md` § Run contract; not driven below).

## How to get to it (user POV)
A stage skill opens a plan for multi-session work, gates each phase after its check, and closes it when every phase is APPROVED. Each step is one appended line, committed through the plan hooks.

## Driving it with zstack-cli
```bash
zstack-cli plan new demo --lane normal --phase p1 --classes output,unit --proof "test -f README.md"   # rc 0; stdout "base: <7hex> rc=0"
git add -A && git commit -qm "docs(plan): open demo"                       # rc 0 (pre-commit runs plan guard)
zstack-cli plan next     # rc 0; "p1 open; next: zstack-cli plan gate p1 --verdict APPROVED --mode gate --judge same-session --judge-model <id>"
zstack-cli plan gate p1 --verdict APPROVED --mode gate --judge same-session --judge-model verify-model   # rc 0, silent
zstack-cli plan close    # rc 0, silent; the plan gains "close: <40hex>"
zstack-cli plan status   # rc 0; "plan demo lane normal base <7hex> rc=0" / "p1 done p1 v1" / "closed <7hex>"
```

## Gotchas
- `close` appends a line; the file stays in `.monows/plans/active/`. Moving it to `completed/` is a separate step.
- A `normal` lane requires proof classes `output,unit`. With `--classes output` alone, `plan new` commits fine, but the guard refuses once the `v:` line from `gate` is staged: `R4: lane normal requires proof classes output,unit; missing unit`.
- A proof that cannot fail (`true`, `:`, `exit 0`, `echo`, `printf`) passes `plan new`'s commit, but the guard refuses once the `v:` line from `gate` is staged: `proof cannot fail (only true, :, exit 0, echo or printf): true`. Use a real check such as `test -f README.md`.
- `--plan <slug>` is needed only when more than one plan is active.
