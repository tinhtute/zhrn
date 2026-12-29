// fast-check properties of the managed-file projection in cli/src/projection/documents.ts
// (the AGENTS.md block and the .gitignore lines), written against the module so the pass
// check runs them on the real file and the broken check on a mutant of it.
// Coverage: property, sampled, real code.

import { array, asyncProperty, constant, constantFrom, oneof, property, sample, string, tuple, type Arbitrary } from 'fast-check'
import { BLOCK_BEGIN, BLOCK_END } from '../../../src/installer/paths'
import type * as Documents from '../../../src/projection/documents'
import { SEED, type Prop } from '../_lib/fc'

type DocumentsModule = Pick<typeof Documents, 'applyAgentsBlock' | 'agentsBlockOf' | 'canonicalAgentsBlock' | 'ensureLines' | 'containsLine' | 'AgentsMarkerError'>

/** Text pieces without the markers; newlines and blank lines on purpose. */
const piece: Arbitrary<string> = oneof(constantFrom('', '\n', '\n\n', '# Title\n', 'text', '  x  ', '<!-- other -->'), string({ maxLength: 6 }))
  .filter((s) => !s.includes('<!-- ZHRN:'))
const text: Arbitrary<string> = array(piece, { maxLength: 5 }).map((ps) => ps.join(''))
const body: Arbitrary<string> = tuple(text, constantFrom('', '\n', '\n\n\n')).map(([t, tail]) => `body ${t}${tail}`)

/** A well-formed AGENTS.md: text, then at most one complete block (any body), then text. */
const wellFormed: Arbitrary<string> = oneof(
  text,
  tuple(text, body, text).map(([a, b, c]) => `${a}${BLOCK_BEGIN}\n${b}\n${BLOCK_END}${c}`),
)

/** Any AGENTS.md, markers placed anywhere: an orphan BEGIN or END included. */
const anyMarkers: Arbitrary<string> = array(oneof(piece, constantFrom(BLOCK_BEGIN, BLOCK_END)), { maxLength: 6 }).map((ps) => ps.join(''))

/** Independent of the module: the first BEGIN has no END after it, and the 1-based line it sits on. */
function orphanAt(content: string): number | undefined {
  const start = content.indexOf(BLOCK_BEGIN)
  if (start < 0 || content.slice(start).includes(BLOCK_END)) return undefined
  return content.slice(0, start).split('\n').length
}

/** 'refused' with the line apply named, or the result. */
function tryApply(m: DocumentsModule, content: string, b: string): { refusedAt: number } | { content: string; changed: boolean } {
  try {
    return m.applyAgentsBlock(content, b)
  } catch (error) {
    if (error instanceof m.AgentsMarkerError) return { refusedAt: error.line }
    throw error
  }
}

const line: Arbitrary<string> = constantFrom('# zhrn managed set', '/.monows/state/', 'node_modules/', ' node_modules/ ', '*.log')
const blob: Arbitrary<string> = array(oneof(line, piece), { maxLength: 5 }).map((ps) => ps.join('\n'))

export function documentsProps(m: DocumentsModule): Record<string, Prop> {
  return {
    // `zstack-cli update` twice is `zstack-cli update` once: the second apply reports no change and keeps the bytes.
    applyIdempotent: property(wellFormed, body, (content, b) => {
      const once = m.applyAgentsBlock(content, b)
      const twice = m.applyAgentsBlock(once.content, b)
      return !twice.changed && twice.content === once.content
    }),
    // After apply the file holds the canonical block, and the text outside the old block is kept.
    applyKeepsOutside: property(wellFormed, body, (content, b) => {
      const r = m.applyAgentsBlock(content, b)
      const wanted = m.canonicalAgentsBlock(b)
      if (m.agentsBlockOf(r.content) !== wanted) return false
      const old = m.agentsBlockOf(content)
      const outside = old === undefined ? content : content.replace(old, '')
      const after = r.content.replace(wanted, '')
      return old === undefined ? after.startsWith(content) : after === outside
    }),
    // ensureLines adds each wanted line once, keeps every existing line, and is idempotent.
    ensureLinesOnce: property(blob, array(line, { minLength: 1, maxLength: 3 }), (b, wants) => {
      const out = m.ensureLines(b, wants)
      return wants.every((w) => m.containsLine(out, w)) && out.startsWith(b) && m.ensureLines(out, wants) === out
    }),
    // orphan-begin: on any file, markers anywhere, apply refuses exactly when the first BEGIN has no END after
    // it, naming that line; otherwise a second apply changes nothing.
    applyIdempotentAnyMarkers: property(anyMarkers, body, (content, b) => {
      const once = tryApply(m, content, b)
      const orphan = orphanAt(content)
      if ('refusedAt' in once) return once.refusedAt === orphan
      if (orphan !== undefined) return false
      const twice = tryApply(m, once.content, b)
      return !('refusedAt' in twice) && !twice.changed && twice.content === once.content
    }),
    // Not vacuous: over this seed's 200 marker files, at least 20 are refused and at least 20 applied.
    nonVacuousMarkers: asyncProperty(constant(null), async () => {
      const batch = await sample(anyMarkers, { seed: SEED, numRuns: 200 })
      const refusedCount = batch.filter((c) => orphanAt(c) !== undefined).length
      return refusedCount >= 20 && batch.length - refusedCount >= 20
    }) as unknown as Prop,
    // Not vacuous: over this seed's 200 files, an existing block is replaced at least 20 times and a new one appended at least 20 times.
    nonVacuous: asyncProperty(constant(null), async () => {
      const batch = await sample(tuple(wellFormed, body), { seed: SEED, numRuns: 200 })
      const had = batch.filter(([c]) => m.agentsBlockOf(c) !== undefined).length
      return had >= 20 && batch.length - had >= 20
    }) as unknown as Prop,
  }
}
