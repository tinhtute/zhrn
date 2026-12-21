// fast-check properties of executeTransaction in cli/src/transaction/plan.ts: a plan
// that fails and reports no rollback failure leaves every file under the root as it
// was. Each case runs real op lists in a temp dir. Coverage: property, sampled, real code.
// Directories are left out of `rollbackKeepsFiles` on purpose: a rollback leaves the
// parent directories it created (bug 1 in TRIAGE.md); `bugProps` holds the repros.

import { mkdirSync, mkdtempSync, readdirSync, readFileSync, lstatSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { array, constant, constantFrom, oneof, property, record, subarray, tuple, type Arbitrary } from 'fast-check'
import type * as Plan from '../../../src/transaction/plan'
import type { Prop } from '../_lib/fc'

type PlanModule = Pick<typeof Plan, 'executeTransaction' | 'TransactionError'>
type Operation = Plan.Operation

const P = ['f', 'g', 'd/x', 'd/e/y', 'h/z']
const initArb = subarray(['f', 'd/x', 'g'])
// 'f/q' under the file f and a rename of a missing source make later steps fail after earlier ones ran.
const opArb: Arbitrary<Operation> = oneof(
  record({ type: constant('write' as const), path: constantFrom(...P), content: constantFrom('1', '2') }),
  record({ type: constant('remove' as const), path: constantFrom(...P) }),
  record({ type: constant('mkdir' as const), path: constantFrom('d', 'k/l', 'f/q') }),
  record({ type: constant('copy' as const), source: constantFrom('f', 'g'), destination: constantFrom(...P) }),
  record({ type: constant('rename' as const), source: constantFrom('f', 'g', 'd'), destination: constantFrom('r', 's/t') }),
)
const caseArb = tuple(initArb, array(opArb, { maxLength: 5 }))

/** Every entry under root except .zhrn: `dir/` lines when withDirs, `file=bytes` lines always. */
function snapshot(root: string, withDirs: boolean): string {
  const out: string[] = []
  const walk = (dir: string, rel: string) => {
    for (const name of readdirSync(dir).sort()) {
      if (rel === '' && name === '.zhrn') continue
      const abs = join(dir, name)
      if (lstatSync(abs).isDirectory()) {
        if (withDirs) out.push(`${rel}${name}/`)
        walk(abs, `${rel}${name}/`)
      } else out.push(`${rel}${name}=${readFileSync(abs, 'utf8')}`)
    }
  }
  walk(root, '')
  return out.join('\n')
}

type Outcome = { kind: 'ok' | 'reported' | 'failed'; before: string; after: string }

/** Runs ops on a fresh root holding `files` (bytes "0"); the tree before and after, and how it ended. */
function run(m: PlanModule, files: string[], ops: Operation[], withDirs: boolean): Outcome {
  const root = mkdtempSync(join(tmpdir(), 'zhrn-formal-tx-'))
  try {
    for (const f of files) {
      mkdirSync(dirname(join(root, f)), { recursive: true })
      writeFileSync(join(root, f), '0')
    }
    const before = snapshot(root, withDirs)
    let kind: Outcome['kind'] = 'ok'
    try {
      m.executeTransaction(root, ops)
    } catch (error) {
      if (!(error instanceof m.TransactionError)) throw error
      kind = error.message.includes('rollback failures') ? 'reported' : 'failed'
    }
    return { kind, before, after: snapshot(root, withDirs) }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

export function planProps(m: PlanModule): Record<string, Prop> {
  // Filled by rollbackKeepsFiles, read by nonVacuous, which runs after it (entries run in order).
  const seen = { cases: 0, changed: 0, failedLate: 0 }
  return {
    // A failed plan without reported rollback failures leaves the same files with the same bytes.
    rollbackKeepsFiles: property(caseArb, ([files, ops]) => {
      const r = run(m, files, ops, false)
      seen.cases++
      if (r.kind === 'ok' && r.after !== r.before) seen.changed++
      if (r.kind === 'failed' && ops.length > 1) seen.failedLate++
      return r.kind !== 'failed' || r.after === r.before
    }),
    // Not vacuous: of the cases above, at least 10% changed the tree and at least 10% failed with more than one op.
    nonVacuous: property(constant(null), () => seen.cases > 0 && seen.changed * 10 >= seen.cases && seen.failedLate * 10 >= seen.cases),
  }
}

/** Not part of the pass check (see TRIAGE.md): each property fails on the real code today. */
export function bugProps(m: PlanModule): Record<string, Prop> {
  return {
    // Bug 1: with directories in the snapshot, a failed plan leaves the parents it created.
    rollbackKeepsTree: property(caseArb, ([files, ops]) => {
      const r = run(m, files, ops, true)
      return r.kind !== 'failed' || r.after === r.before
    }),
    // Bug 2: "f" and "f/" name one target, so a plan naming both must be refused.
    oneOpPerTarget: property(constantFrom('f', 'g'), (p) => run(m, ['f', 'g'], [{ type: 'write', path: p, content: '1' }, { type: 'remove', path: `${p}/` }], false).kind !== 'ok'),
  }
}
