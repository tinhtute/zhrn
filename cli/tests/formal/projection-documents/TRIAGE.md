# Triage fragment: cli/src/projection/documents.ts (pilot, formal-gate T5)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/projection/documents.ts` | fits: applyAgentsBlock and ensureLines are pure string transforms that install and update call | none: string splicing, not a transition system | none: stateless string transforms, and the module loads .md text imports and node:crypto at top level; fast-check covers update-twice on the real code |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/projection/documents.ts` | fast-check | real code, sampled 200 runs over well-formed AGENTS.md files: apply is idempotent, keeps the text outside the block, ensureLines adds each line once, non-vacuous | 0.18s | yes | orphan-begin (repro below) |

orphan-begin: an AGENTS.md that holds `<!-- ZHRN:BEGIN -->` with no `<!-- ZHRN:END -->` is
not idempotent under apply, and the second apply deletes the owner's text.
cli/src/projection/documents.ts:20-26 (`agentsSpan`) finds no span, so `applyAgentsBlock`
(:32-40) appends a new block; on the next apply `agentsSpan` takes the orphan BEGIN as the
start and the appended END as the end, and replaces everything between them.
`install.ts:166` and `update.ts:143` call it. From cli/:

    bun --bun -e "import { applyAgentsBlock as a } from './src/projection/documents'; const x = a('# Notes\n<!-- ZHRN:BEGIN -->\nmy own rules\n', 'body'); console.log(JSON.stringify(a(x.content, 'body')))"

prints `{"content":"# Notes\n<!-- ZHRN:BEGIN -->\nbody\n<!-- ZHRN:END -->\n","changed":true}`: the
line `my own rules` is gone. `orphanProps` in documents.props.ts reproduces it (exit 10,
`[violation] applyIdempotentAnyMarkers`); it is not part of the pass check. Not fixed
(cli/src is outside this task's write set):

    bun --bun -e "import * as m from './src/projection/documents'; import { orphanProps } from './tests/formal/projection-documents/documents.props'; import { runProps } from './tests/formal/_lib/fc'; process.exit(await runProps(orphanProps(m), 200))"
