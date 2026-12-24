// fast-check properties of the plan block grammar (cli/src/plan/block.ts), written
// against the module so the pass check runs them on the real file and the broken
// check on a mutant of it. Coverage: property, sampled, real code.

import { array, boolean, constant, constantFrom, integer, oneof, option, record, string, stringMatching, subarray, uniqueArray, property, type Arbitrary } from 'fast-check'
import type * as BlockModule from '../../../src/plan/block'
import { ASKS, UNTIL, type Block, type BlockRecord, type Contract, type EndLine } from '../../../src/plan/types'
import type { Prop } from '../_lib/fc'

type M = Pick<typeof BlockModule, 'parseBlock' | 'serializeBlock' | 'blockEnd'>

const name = stringMatching(/^[a-z0-9][a-z0-9-]{0,6}$/)
const sha = stringMatching(/^[0-9a-f]{40}$/)
const proof = stringMatching(/^[!-~]([ -~]{0,10}[!-~])?$/)
const end: Arbitrary<EndLine> = oneof(record({ kind: constant('close' as const), sha }), record({ kind: constant('abandon' as const), sha, reason: proof }))
const classes = subarray(['output', 'unit', 'integration', 'property', 'model', 'proof'] as const, { minLength: 1 })

/** Canonical blocks: seqs count up per phase and kind, BLOCKED lines carry no judge fields. */
export const blockArb: Arbitrary<Block> = uniqueArray(name, { minLength: 1, maxLength: 3 }).chain((names) =>
  record({
    lane: constantFrom('tiny' as const, 'normal' as const, 'high-risk' as const),
    base: option(record({ sha, rc: integer({ min: 0, max: 255 }) }), { nil: null }),
    sets: array(record({ phase: constantFrom(...names), classes, proofs: array(proof, { minLength: 1, maxLength: 3 }) }), { maxLength: 5 }),
    vs: array(
      record({
        phase: constantFrom(...names),
        verdict: constantFrom('APPROVED', 'REQUEST_CHANGES', 'BLOCKED'),
        sha,
        mode: constantFrom('gate', 'full', 'bounded'),
        judge: constantFrom('independent', 'same-session'),
      }),
      { maxLength: 5 },
    ),
    end: option(end, { nil: null }),
  }).map((b) => {
    const seq = new Map<string, number>()
    const next = (k: string): number => {
      const n = (seq.get(k) ?? 0) + 1
      seq.set(k, n)
      return n
    }
    const records: BlockRecord[] = b.sets.map((s) => ({ kind: 'p', phase: s.phase, seq: next('p' + s.phase), classes: [...s.classes], proofs: s.proofs }) as BlockRecord)
    for (const v of b.vs) {
      const blocked = v.verdict === 'BLOCKED'
      records.push({
        kind: 'v',
        phase: v.phase,
        seq: next('v' + v.phase),
        verdict: v.verdict,
        mode: blocked ? null : v.mode,
        judge: blocked ? null : v.judge,
        judgeModel: blocked ? null : 'opus',
        judgedSha: blocked ? null : v.sha,
        proofHash: blocked ? null : 'abcdefabcdef',
      } as BlockRecord)
    }
    if (b.end !== null) records.push(b.end)
    return { version: 1, lane: b.lane, base: b.base, contract: null, phases: names.map((n) => ({ name: n, after: [] })), records } as Block
  }),
)

const role = name.filter((n) => n !== 'agent')
export const contractArb: Arbitrary<Contract> = record({ until: constantFrom(...UNTIL), decides: role, accepts: role })
export const answerArb = record({ kind: constant('a' as const), ask: constantFrom(...ASKS), answer: constantFrom('yes' as const, 'no' as const), by: name, sha, contractHash: stringMatching(/^[0-9a-f]{12}$/) })

/** Blocks with a contract, some of them before their phases: answers stand before, between and after the p and v lines. */
export const contractBlockArb: Arbitrary<Block> = record({ b: blockArb, contract: contractArb, answers: array(record({ a: answerArb, at: integer({ min: 0, max: 10 }) }), { maxLength: 5 }), bare: boolean() })
  .filter(({ b }) => !b.phases.some((p) => (ASKS as readonly string[]).includes(p.name)))
  .map(({ b, contract, answers, bare }) => {
    const records: BlockRecord[] = bare ? [] : b.records.filter((r) => r.kind === 'p' || r.kind === 'v')
    for (const [i, { a, at }] of answers.entries()) {
      const { kind, ask, ...rest } = a
      records.splice(at, 0, { kind, ask, seq: i + 1, ...rest })
    }
    const last = b.records.filter((r) => r.kind === 'abandon' || (r.kind === 'close' && !bare))
    return { ...b, contract, phases: bare ? [] : b.phases, records: [...records, ...last] }
  })

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)

export function blockProps(m: M): Record<string, Prop> {
  return {
    // Round trip: the serialised block reads back as itself, and both end readers agree on where it stops.
    roundTrip: property(blockArb, string(), (b, body) => {
      const text = m.serializeBlock(b)
      const parsed = m.parseBlock(text + body)
      return parsed.ok && same(parsed.block, b) && parsed.end === text.length && m.blockEnd(new TextEncoder().encode(text + body)) === text.length
    }),
    // Any other version is refused as unsupported, whatever follows the marker.
    newerRefused: property(blockArb, integer({ min: 2, max: 99 }), string(), (b, version, body) => {
      const parsed = m.parseBlock(m.serializeBlock(b).replace('zhrn-plan: 1', `zhrn-plan: ${version}`) + body)
      return !parsed.ok && parsed.reason === 'unsupported' && parsed.line === 2
    }),
    // Non-vacuous: the generator reaches multi-proof p lines, v lines, close lines and abandon lines.
    nonVacuous: property(array(blockArb, { minLength: 50, maxLength: 50 }), (batch) => {
      const recs = batch.flatMap((b) => b.records)
      return recs.some((r) => r.kind === 'p' && r.proofs.length > 1) && recs.some((r) => r.kind === 'v') && recs.some((r) => r.kind === 'close') && recs.some((r) => r.kind === 'abandon')
    }),
  }
}

export function contractProps(m: M): Record<string, Prop> {
  return {
    roundTrip: property(contractBlockArb, string(), (b, body) => {
      const text = m.serializeBlock(b)
      const parsed = m.parseBlock(text + body)
      return parsed.ok && same(parsed.block, b) && parsed.end === text.length
    }),
    // Non-vacuous: the generator reaches answers with and without phases, and abandoned drafts.
    nonVacuous: property(array(contractBlockArb, { minLength: 50, maxLength: 50 }), (batch) =>
      [true, false].every((bare) => batch.some((b) => (b.phases.length === 0) === bare && b.records.some((r) => r.kind === 'a'))) && batch.some((b) => b.phases.length === 0 && b.records.some((r) => r.kind === 'abandon')),
    ),
  }
}
