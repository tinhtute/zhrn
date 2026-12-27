## Why
Briefs lose their done check before a plan locks; plan `.monows/plans/active/distilled-briefs.md`, requirement R1.

## What changed
- Adds the brief card at `skills/poteto-mode/references/brief.md`.
- Routes a brief-shaped request to it from `skills/poteto-mode/SKILL.md:32`.

## Scope
- Covers the card and its guard; the writing shapes are a separate phase.

## Blast Radius
Adds one reference and one router row; no existing route changes.

## Verification
- `bash scripts/ci/test-brief-card.sh` → exit 0, every check `ok`.
- `bash scripts/ci/validate-skills.sh` → exit 0, `✅ 25 skill(s) valid`.
- Builds on zhrn 0.46.3, released 2026-12-17: https://github.com/tinhtute/zhrn/pull/438

## Exercised

- `bash scripts/ci/test-brief-card.sh` → the card passes and the done-check fixture is rejected
- Failure case: `bash scripts/ci/test-brief-card.sh scripts/ci/fixtures/brief-card/missing-done-check.md` → exit 1
- Not exercised: nothing
- Try it: `bash scripts/ci/test-brief-card.sh`

## Risk

**Verdict:** low risk, judged on 98bbc60aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa (judge: independent, judge_model: claude-opus-5-5, judge_session: a1b2c3)

- Size: 120 counted lines (40 excluded) → ok
- Always-review paths: none
- Tests: ok
- Exercise: ok
- Plan: ok
- What the checks would miss: a card that reads well but asks the wrong question; a person reading the diff catches that no better than the guard.
