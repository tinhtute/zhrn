// fast-check, broken variant: documents.ts without the "block already canonical" check,
// so every apply rewrites the block and reports a change. `applyIdempotent` must fail.
import type * as Documents from '../../../src/projection/documents'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { documentsProps } from './documents.props'

await main(async () =>
  documentsProps(
    await mutant<typeof Documents>('src/projection/documents.ts', [
      ['if (content.slice(span.start, span.end) === wanted) return { content, changed: false }', ''],
    ]),
  ),
)
