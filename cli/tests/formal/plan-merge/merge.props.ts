// fast-check properties of the plan merge driver's block union (cli/src/plan/merge.ts
// mergeBlocks), written against the module so the pass check runs them on the real
// file and the broken check on a mutant of it. Coverage: property, sampled, real code.

import { array, constant, constantFrom, integer, oneof, property, record, subarray, tuple, uniqueArray, type Arbitrary } from 'fast-check'
import type * as Merge from '../../../src/plan/merge'
import { LANES, type AnswerLine, type Base, type Block, type BlockRecord, type Phase, type ProofClass } from '../../../src/plan/types'
import type { Prop } from '../_lib/fc'

type MergeModule = Pick<typeof Merge, 'mergeBlocks' | 'sortRecords' | 'recordKey'>

const SHA = ['a'.repeat(40), 'b'.repeat(40)]
const PHASES: Phase[] = [
  { name: 'build', after: [] },
  { name: 'ship', after: ['build'] },
]

/** Small pools on purpose: two sides often hold the same key, with equal or different bytes. */
const pLine: Arbitrary<BlockRecord> = record({
  kind: constant('p' as const),
  phase: constantFrom('build', 'ship'),
  seq: integer({ min: 1, max: 3 }),
  classes: constantFrom<ProofClass[]>(['unit'], ['output', 'unit']),
  proofs: constantFrom<string[]>(['bun test'], ['true']),
})

const vLine: Arbitrary<BlockRecord> = oneof(
  record({
    kind: constant('v' as const),
    phase: constantFrom('build', 'ship'),
    seq: integer({ min: 1, max: 3 }),
    verdict: constantFrom('APPROVED' as const, 'REQUEST_CHANGES' as const),
    mode: constantFrom('full' as const, 'gate' as const),
    judge: constant('independent' as const),
    judgeModel: constant('opus'),
    judgedSha: constantFrom(...SHA),
    proofHash: constantFrom('0123456789ab', 'ba9876543210'),
  }),
  record({
    kind: constant('v' as const),
    phase: constantFrom('build', 'ship'),
    seq: integer({ min: 1, max: 3 }),
    verdict: constantFrom('BLOCKED' as const, 'UNBLOCKED' as const),
    mode: constant(null),
    judge: constant(null),
    judgeModel: constant(null),
    judgedSha: constant(null),
    proofHash: constant(null),
  }),
)

const endLine: Arbitrary<BlockRecord> = oneof(
  record({ kind: constant('close' as const), sha: constantFrom(...SHA) }),
  record({ kind: constant('abandon' as const), sha: constantFrom(...SHA), reason: constantFrom('dropped', 'replaced') }),
)

const anyRecord = oneof({ arbitrary: pLine, weight: 4 }, { arbitrary: vLine, weight: 4 }, { arbitrary: endLine, weight: 1 })
const baseArb: Arbitrary<Base | null> = oneof(constant(null), record({ sha: constantFrom(...SHA), rc: constantFrom(0, 1) }))

function sides(m: MergeModule): Arbitrary<[Block, Block, Block]> {
  const recs = uniqueArray(anyRecord, { maxLength: 4, selector: m.recordKey })
  const block = (records: BlockRecord[], lane: Block['lane'], base: Base | null): Block => ({ version: 1, lane, base, contract: null, phases: PHASES, records })
  // a and b each keep part of o and add their own records: mostly clean merges, some clashes.
  return tuple(recs, constantFrom(...LANES), baseArb).chain(([o, lane, base]) => {
    const side = tuple(subarray(o), recs, oneof(constant(lane), constantFrom(...LANES)), oneof(constant(base), baseArb)).map(([kept, added, l, b]) => {
      const seen = new Set(kept.map(m.recordKey))
      return block([...kept, ...added.filter((r) => !seen.has(m.recordKey(r)))], l, b)
    })
    return tuple(constant(block(o, lane, base)), side, side)
  })
}

/** Three blocks under one contract. Each side answered 0 to 2 more asks than o, or the same ones: some only one side did, some both. */
const answerSides: Arbitrary<[Block, Block, Block]> = tuple(...[2, 2, 2].map((maxLength) => array(tuple(constantFrom('deploy' as const, 'accept' as const, 'live' as const), constantFrom('yes' as const, 'no' as const)), { maxLength }))).map(([o = [], a = [], b = []]) => {
  const block = (said: ['deploy' | 'accept' | 'live', 'yes' | 'no'][]): Block => {
    const seq = { deploy: 0, accept: 0, live: 0 }
    const records = said.map(([ask, answer]): AnswerLine => ({ kind: 'a', ask, seq: (seq[ask] += 1), answer, by: 'owner', sha: 'a'.repeat(40), contractHash: '0123456789ab' }))
    return { version: 1, lane: 'normal', base: null, contract: { until: 'live', decides: 'owner', accepts: 'client' }, phases: PHASES, records }
  }
  return [block(o), block([...o, ...a]), block([...o, ...b])]
})

const same = (x: unknown, y: unknown): boolean => JSON.stringify(x) === JSON.stringify(y)

export function mergeProps(m: MergeModule): Record<string, Prop> {
  const arb = sides(m)
  return {
    // merge.ts:69 "Commutative in (a, b)": the same verdict and, when ok, the same block.
    commutative: property(arb, ([o, a, b]) => {
      const x = m.mergeBlocks(o, a, b)
      const y = m.mergeBlocks(o, b, a)
      return x.ok === y.ok && (!x.ok || !y.ok || same(x.block, y.block))
    }),
    // The records of an ok result are the set union of o, a and b by recordKey, each with its own bytes.
    union: property(arb, ([o, a, b]) => {
      const r = m.mergeBlocks(o, a, b)
      if (!r.ok) return true
      const all = [...o.records, ...a.records, ...b.records]
      const keys = new Set(all.map(m.recordKey))
      if (r.block.records.length !== keys.size) return false
      return all.every((rec) => r.block.records.some((got) => m.recordKey(got) === m.recordKey(rec) && same(got, rec)))
    }),
    // An ok result is written in the one canonical order (sortRecords), the end line last.
    canonical: property(arb, ([o, a, b]) => {
      const r = m.mergeBlocks(o, a, b)
      if (!r.ok) return true
      const recs = r.block.records
      return same(m.sortRecords(recs), recs) && recs.every((x, i) => (x.kind !== 'close' && x.kind !== 'abandon') || i === recs.length - 1)
    }),
    // A refusal names the same field and rule in both argument orders (the lexicographically first clashing key).
    refusalCommutative: property(arb, ([o, a, b]) => {
      const x = m.mergeBlocks(o, a, b)
      const y = m.mergeBlocks(o, b, a)
      return x.ok || y.ok || (x.field === y.field && x.rule === y.rule)
    }),
    // Answers: a clean merge holds one side's list, in its order, and every other list is the start of it.
    // The verdict and the block do not depend on the side.
    answerOrder: property(answerSides, ([o, a, b]) => {
      const x = m.mergeBlocks(o, a, b)
      if (!same(x, m.mergeBlocks(o, b, a))) return false
      const [short, long] = a.records.length < b.records.length ? [a.records, b.records] : [b.records, a.records]
      const oneList = same(short, long.slice(0, short.length))
      return x.ok ? oneList && same(x.block.records, long) : !oneList
    }),
    answersNonVacuous: property(array(answerSides, { minLength: 100, maxLength: 100 }), (batch) => {
      const ok = batch.filter(([o, a, b]) => m.mergeBlocks(o, a, b).ok).length
      return ok >= 10 && batch.length - ok >= 5
    }),
    // Not vacuous: in every batch of 50 generated triples, at least 10 merge cleanly and at least 5 conflict.
    nonVacuous: property(array(arb, { minLength: 50, maxLength: 50 }), (batch) => {
      const ok = batch.filter(([o, a, b]) => m.mergeBlocks(o, a, b).ok).length
      return ok >= 10 && batch.length - ok >= 5
    }),
    // Idempotent: a block merged with itself over itself is itself, records in canonical order.
    idempotent: property(arb, ([, a]) => {
      const r = m.mergeBlocks(a, a, a)
      return r.ok && same(r.block, { ...a, records: m.sortRecords(a.records) })
    }),
  }
}

