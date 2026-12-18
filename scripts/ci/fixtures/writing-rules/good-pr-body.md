## Why
- Briefs lose their done check before a plan locks: `.monows/plans/active/distilled-briefs.md` R1.

## What changed
- Adds the card at `skills/poteto/references/brief.md`.
- Routes it from `skills/poteto/SKILL.md:31`.

## Verification
- `bash scripts/ci/test-brief-card.sh` → exit 0, full output in `logs/brief-card.txt`.
- Builds on zhrn 0.46.3, released 2026-12-17: https://github.com/tinhtute/zhrn/pull/438
