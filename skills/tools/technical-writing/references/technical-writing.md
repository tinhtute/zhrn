# Written evidence: PR body, release note, handoff
Loaded by [../SKILL.md](../SKILL.md) for a PR body, a release note or a handoff. Each shape is a list of claims, and every claim can be checked against something a reader can open. Wording rules (P1-P6, C1-C5) still apply; these rules decide what may be claimed.

## Pointer rule
A pointer is one of three things: a path (`path` or `path:line` in the repository or the plan), a command with its output (the command in backticks, its exit code, and the output tail or a path to the full log), or a URL (a PR, an issue, a CI run, a published page).

- **E1.** One claim per line, and every claim line carries a pointer. A claim with no pointer gets one or is cut.
- **E2.** No unsupported number: a count, a percentage, a duration or a size appears only on a line whose pointer produced it, a command with its output or a URL; a bare path produces no number. A version, a PR or issue number and a date name a thing; they still sit on a line with a pointer, like any claim.
- **E3.** No first-person experience claim (`in my experience`, `I have seen this work`) that no artifact in the repository or the plan supports. Write the artifact instead of the experience (the command with its output, the path, the URL), or cut the claim.
- **E4.** No claim attributed to a named person without a link to where they said it.
- **E5.** Never write in someone else's voice: a quote is a link plus their exact words, never a paraphrase presented as theirs.

## PR body
The sections are the `git` skill's PR template (`references/workflow.md`: Why, What changed, Scope, Blast Radius, Verification) and the `check` skill's `## Exercised` and `## Risk`; this shape adds only the pointer rule. A claim line says what changed, what was verified or exercised, or states a number, and carries a pointer (E1-E5). Not claim lines: a label (`**Where to look**`), a verdict or field line those templates define (`**Verdict:**`, `**Revert:**`, `- Size:`, `- Tests: ok`, `- Try it:`), an explicit `none` or `nothing` line, and the intent prose under Why, Scope, Blast Radius and an optional Tradeoffs, which E2-E5 still cover.

- Why: the plan path or the issue URL, when one exists.
- What changed: the path that carries each change, or the PR or issue URL.
- Verification and Exercised: each command with its output (exit code or observed result), or the URL of the CI run or log.

## Release note
The entries C1-C5 produce, each ending with a pointer: the PR URL, or the commit range command and its output. A breaking change also points at its migration step's documentation path. A number about the release (speed, size, count) needs the artifact that measured it (E2); without one, state the change without the number.

## Handoff
The continuity facts a handoff records (done, in progress, blockers, proof gaps, next action), one per line, each with a pointer: the plan path with the `## Log` or `## Validation` line, the command with its output, or a URL. A blocker names its unblock condition and points at the evidence of the block.
