// fast-check properties of OwnershipLedger (cli/src/installer/ownership.ts) against a
// Map model: set/record/remove sequences over a raw ledger that also holds foreign lines.
// Coverage: property, sampled, real code (in memory, no file system).

import { array, constantFrom, oneof, property, record, tuple } from 'fast-check'
import type * as Ownership from '../../../src/installer/ownership'
import type { Prop } from '../_lib/fc'

type OwnershipModule = Pick<typeof Ownership, 'OwnershipLedger'>

const kinds = constantFrom('file', 'gitignore', 'hook')
const names = constantFrom('AGENTS.md', '.gitignore', '# zhrn managed set', 'a b', 'pre-commit')
const origins = constantFrom('created_by_installer', 'preexisting', 'unknown', 'x y')
// No tab count of exactly two, no newline: the parser skips these and serialize must keep them.
const foreign = constantFrom('# note', 'loose', 'a\tb', 'a\tb\tc\td', '', '  ')

const row = tuple(kinds, names, origins).map(([k, n, o]) => ({ raw: `${k}\t${n}\t${o}`, k, n, o, foreign: false }))
const foreignLine = foreign.map((raw) => ({ raw, k: '', n: '', o: '', foreign: true }))
const rawLedger = record({ lines: array(oneof(row, foreignLine), { maxLength: 6 }), trailing: constantFrom('', '\n') })

type Op = { op: 'set' | 'record' | 'remove'; k: string; n: string; o: string }
const opName = constantFrom<Op['op']>('set', 'record', 'remove')
const ops = array(record({ op: opName, k: kinds, n: names, o: origins }), { maxLength: 8 })

const keyOf = (k: string, n: string): string => `${k}\t${n}`
const allKeys = (): [string, string][] => ['file', 'gitignore', 'hook'].flatMap((k) => ['AGENTS.md', '.gitignore', '# zhrn managed set', 'a b', 'pre-commit'].map((n) => [k, n] as [string, string]))

function run(m: OwnershipModule, raw: { lines: { raw: string; k: string; n: string; o: string; foreign: boolean }[]; trailing: string }, seq: Op[]) {
  const text = raw.lines.map((l) => l.raw).join('\n') + (raw.lines.length > 0 ? raw.trailing : '')
  const ledger = m.OwnershipLedger.parse(text)
  const model = new Map<string, string>()
  for (const l of raw.lines) if (!l.foreign) model.set(keyOf(l.k, l.n), l.o)
  const returned: boolean[] = []
  for (const { op, k, n, o } of seq) {
    if (op === 'set') {
      ledger.set(k, n, o)
      model.set(keyOf(k, n), o)
    } else if (op === 'remove') {
      ledger.remove(k, n)
      model.delete(keyOf(k, n))
    } else {
      const first = model.get(keyOf(k, n)) ?? o
      model.set(keyOf(k, n), first)
      returned.push(ledger.record(k, n, o) === first)
    }
  }
  return { text, ledger, model, returned }
}

export function ledgerProps(m: OwnershipModule): Record<string, Prop> {
  return {
    // get/has agree with the model after any sequence; record keeps the first origin and returns it.
    matchesModel: property(rawLedger, ops, (raw, seq) => {
      const { ledger, model, returned } = run(m, raw, seq)
      return returned.every(Boolean) && allKeys().every(([k, n]) =>
        ledger.has(k, n) === model.has(keyOf(k, n)) && ledger.get(k, n) === (model.get(keyOf(k, n)) ?? 'unknown'))
    }),
    // serialize → parse gives back every origin, and every foreign line survives in place.
    roundTrip: property(rawLedger, ops, (raw, seq) => {
      const { ledger, model } = run(m, raw, seq)
      const out = ledger.serialize()
      const again = m.OwnershipLedger.parse(out)
      const lines = out.split('\n')
      const kept = raw.lines.filter((l) => l.foreign && l.raw.length > 0).every((l) => lines.includes(l.raw))
      return kept && allKeys().every(([k, n]) => again.get(k, n) === (model.get(keyOf(k, n)) ?? 'unknown'))
    }),
    // No-op round trip: a ledger nobody touched serializes to its own bytes.
    untouched: property(rawLedger, (raw) => {
      const { text, ledger } = run(m, raw, [])
      return ledger.serialize() === text.split(/(?<=\n)/).filter((l) => l.length > 0).join('')
    }),
    // Not vacuous: a record on a row already present must not overwrite it.
    nonVacuous: property(kinds, names, (k, n) => {
      const ledger = m.OwnershipLedger.empty()
      ledger.set(k, n, 'preexisting')
      return ledger.record(k, n, 'created_by_installer') === 'preexisting' && ledger.get(k, n) === 'preexisting'
    }),
  }
}
