Ship the brief card for plan `.monows/plans/active/distilled-briefs.md`.

## Changes
- Adds the card at `skills/poteto/references/brief.md`.
- Routes it from `skills/poteto/SKILL.md:31`.

## Evidence
- `bash scripts/ci/test-brief-card.sh` → exit 0, `1 ok` tail in `logs/brief-card.txt`.
- Builds on zhrn 0.46.3, released 2026-12-17: https://github.com/tinhtute/zhrn/pull/438
