// fast-check, pass variant: the AGENTS.md block and .gitignore lines of the real
// cli/src/projection/documents.ts.
// Run: (cd cli && bun --bun tests/formal/projection-documents/documents.fc.ts); exit 0 pass, 10 violation.
import * as documents from '../../../src/projection/documents'
import { main } from '../_lib/fc'
import { documentsProps } from './documents.props'

await main(() => documentsProps(documents))
