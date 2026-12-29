# Playbook: check (Validation evidence)
Loaded by [check-durable.md](check-durable.md) step 8.
## Validation Entry Format
```markdown
- <UTC> — phase `<phase-slug>` — verdict: APPROVED — mode: gate
  - `<command>` — <result in at most 3 lines>
  - scope: on target | drift | incomplete — <one line>
  - proof_classes: output, unit, integration (the lane's required proof, [check.md](check.md) § Lane Matrix)
  - requirements: R1 met (<proof>) | R2 not met (<gap>) | R3 partial (→ <phase>)
  - rollback_point: <commit the phase can be reverted to>
  - requests: none | <numbered findings with path:line>
  - not_independently_verified: <aspect> (same-session only)
  - judge: independent | same-session
  - judge_model: <model identifier>
  - judged_sha: <full SHA of the commit the judge reviewed>
```

Every Validation entry must include timestamp, stable phase slug, exact command/result and concise output, plus every field above. The entry is the evidence a person reads; the commit-time guard never reads it. It judges the block: the `v:` line `zstack-cli plan gate` writes and the phase's current `p:` proof set, so keep the two in step. (Only `zstack-cli plan migrate` reads entries, to build `v:` lines for an older plan; there the first line must carry `verdict: <VERDICT>`.) What the guard holds an approvable `v:` line to:

- The phase's proof set lists every class the lane requires (`--classes` of `zstack-cli plan new` or `amend`); a missing class is refused by name.
- When the range's changed paths match a domain of `.monows/proof-policy.json` at the base, the gated phase's proof set also lists that domain's class (`property`, `model` or `proof`; [check.md](check.md) § Lane Matrix); a missing class is rejected as `POLICY:`. The domain's `checks` run again under `--range`, in CI, whether the set holds them or not; run them before the gate, since a commit only names them.
- Every proof of the set re-runs and exits 0. Cite the same commands in the entry, each a sub-bullet that starts with the bare command in single backticks.
- On a plan with a run contract, each acceptance command of the Goal is, character for character, a proof in the current set of some phase, and the Goal is the one last confirmed.
- At the effective `high-risk` lane or in mode `full` the line carries `independent`, a `--judge-model` naming the model the judge ran on, from `judges` in the range base's `models.json` (a family name admits its versions: `fable` admits a versioned id such as `claude-fable-5-2`), and a `--sha` inside the range: the base itself, a commit HEAD contains that the base does not, or a commit with the same `git patch-id` as one of those (a rebase keeps the verdict). At commit time the base is the default branch's merge-base.

Validation is append-only from an entry's first commit; never replace committed evidence. The one exception is closing compaction (`handoff.md` step 6), which keeps the last entry per phase byte-identical. `## Log` `blocked`/`decision` entries follow the same rule. The guard enforces it on the block's `p:`, `v:` and `a:` lines, and on these texts only while a plan is migrated; otherwise it is yours to keep. An uncommitted entry may still be reshaped.

**Proof re-execution contract** — each proof re-runs from the repository root under `sh -c` on a bare checkout: no prior `cd`, virtualenv, or alias (carry them inline: `cd cli && bun test`; bash-only syntax → `bash -c '…'`). It must not depend on environment variables, binary presence, or OS version. Timeout 300 s when `timeout`/`gtimeout` exists. A proof must be able to fail: the hook rejects one built only from `true`, `:`, `exit 0`, `echo` or `printf`, a `cargo test` run that passes 0 tests, and any entry in a range that adds a Rust `#[test]` with an empty body.
## What the Guards Cannot Check
Name any that applies in `proof_gaps:`: `judge: independent` is testimony (the guard checks that `judge_model:` is allowlisted and `judged_sha:` is in range, not that a separate session ran the review, nor that a rebase's new base left the judged patch's files alone); an `a:` answer is testimony too (the guard checks its role and its Goal hash, not who typed it); an entry that disagrees with its `v:` line is not noticed; a line added and removed inside one push is unseen; a `requirements:` line is testimony, and the proof it cites re-runs only as part of the phase's proof set.
