# Triage fragment: cli/src/projection/documents.ts (pilot, formal-gate T5)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/projection/documents.ts` | fits: applyAgentsBlock and ensureLines are pure string transforms that install and update call | none: string splicing, not a transition system | none: stateless string transforms, and the module loads .md text imports and node:crypto at top level; fast-check covers update-twice on the real code |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/projection/documents.ts` | fast-check | real code, sampled 200 runs over well-formed AGENTS.md files and over files with markers anywhere: apply is idempotent, keeps the text outside the block, refuses exactly an orphan BEGIN and is idempotent otherwise, ensureLines adds each line once, non-vacuous | 0.2s | yes | orphan-begin (fixed) |

orphan-begin (fixed): an AGENTS.md that held `<!-- ZHRN:BEGIN -->` with no `<!-- ZHRN:END -->` was
not idempotent under apply: `agentsSpan` found no span, so `applyAgentsBlock` appended a new
block, and on the next apply took the orphan BEGIN as the start and deleted the owner's text up to
the appended END. The owner chose refusal, no auto-repair: `applyAgentsBlock` now throws
`AgentsMarkerError` naming the line when the first BEGIN has no END after it (`orphanBeginLine`),
`zhrn install` fails with that message before its transaction, and `zhrn update` refuses with it
(also under `--force`); neither writes anything.
Checks: `applyIdempotentAnyMarkers` (restated: refuses exactly an orphan BEGIN, naming its line,
otherwise idempotent) and `nonVacuousMarkers` in `documentsProps` are in the pass check
`documents.fc.ts` (run by `bash scripts/ci/test-formal-pilot.sh`); unit tests in
`cli/tests/unit/projection/documents.test.ts`, `cli/tests/unit/installer/install.test.ts` and
`cli/tests/unit/installer/update.test.ts`.
