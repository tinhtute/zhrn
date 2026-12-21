// fast-check properties of the managed-file projection in cli/src/projection/documents.ts
// (the AGENTS.md block and the .gitignore lines), written against the module so the pass
// check runs them on the real file and the broken check on a mutant of it.
// Coverage: property, sampled, real code.

import { array, asyncProperty, constant, constantFrom, oneof, property, sample, string, tuple, type Arbitrary } from 'fast-check'
import { BLOCK_BEGIN, BLOCK_END } from '../../../src/installer/paths'
import type * as Documents from '../../../src/projection/documents'
import { SEED, type Prop } from '../_lib/fc'

type DocumentsModule = Pick<typeof Documents, 'applyAgentsBlock' | 'agentsBlockOf' | 'canonicalAgentsBlock' | 'ensureLines' | 'containsLine'>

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

const line: Arbitrary<string> = constantFrom('# zhrn managed set', '/.monows/state/', 'node_modules/', ' node_modules/ ', '*.log')
const blob: Arbitrary<string> = array(oneof(line, piece), { maxLength: 5 }).map((ps) => ps.join('\n'))

export function documentsProps(m: DocumentsModule): Record<string, Prop> {
  return {
    // `zhrn update` twice is `zhrn update` once: the second apply reports no change and keeps the bytes.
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
    // Not vacuous: over this seed's 200 files, an existing block is replaced at least 20 times and a new one appended at least 20 times.
    nonVacuous: asyncProperty(constant(null), async () => {
      const batch = await sample(tuple(wellFormed, body), { seed: SEED, numRuns: 200 })
      const had = batch.filter(([c]) => m.agentsBlockOf(c) !== undefined).length
      return had >= 20 && batch.length - had >= 20
    }) as unknown as Prop,
  }
}

/** Not part of the pass check (see TRIAGE.md, orphan-begin): apply is idempotent on any file, orphan markers included. */
export function orphanProps(m: DocumentsModule): Record<string, Prop> {
  return {
    applyIdempotentAnyMarkers: property(anyMarkers, body, (content, b) => {
      const once = m.applyAgentsBlock(content, b)
      return !m.applyAgentsBlock(once.content, b).changed
    }),
  }
}
