// fast-check properties of planRetirement (cli/src/installer/retirement.ts): over every mix
// of on-disk bytes, recorded base hash, ownership row and saved original for two retired
// playbook paths, it removes only a file zstack-cli created and the consumer left unchanged,
// restores only a pre-existing file's saved original, and drops every path it settles
// from the base and the ledger. Coverage: property, sampled, real code and file system.

import { constantFrom, property, record, tuple } from 'fast-check'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { originalFileNames, ORIGINAL_DIR } from '../../../src/installer/paths'
import { OwnershipLedger } from '../../../src/installer/ownership'
import type * as Retirement from '../../../src/installer/retirement'
import { sha256 } from '../../../src/projection/documents'
import type { Prop } from '../_lib/fc'
import { writeAt } from '../installer-uninstall/repo'

type RetirementModule = Pick<typeof Retirement, 'planRetirement' | 'retiredLegacyPaths'>

const enc = (s: string): Uint8Array => new TextEncoder().encode(s)
const state = record({
  current: constantFrom<string | undefined>(undefined, 'shipped\n', 'edited\n'),
  base: constantFrom(false, true),
  origin: constantFrom<string | undefined>(undefined, 'created_by_installer', 'preexisting', 'unknown'),
  original: constantFrom<string | undefined>(undefined, 'mine\n'),
})
type State = typeof state extends import('fast-check').Arbitrary<infer T> ? T : never

function plan(m: RetirementModule, states: State[]) {
  const root = mkdtempSync(join(tmpdir(), 'zstack-cli-formal-retire-'))
  const paths = m.retiredLegacyPaths.slice(0, states.length)
  const base = new Map<string, string>()
  const ledger = OwnershipLedger.empty()
  states.forEach((st, i) => {
    const path = paths[i] as string
    if (st.current !== undefined) writeAt(root, path, st.current)
    if (st.base) base.set(path, sha256(enc('shipped\n')))
    if (st.origin !== undefined) ledger.set('file', path, st.origin)
    if (st.original !== undefined) writeAt(root, `${ORIGINAL_DIR}/${originalFileNames(path)[0]}`, st.original)
  })
  return { paths, result: m.planRetirement(root, base, ledger) }
}

export function retireProps(m: RetirementModule): Record<string, Prop> {
  return {
    safe: property(tuple(state, state), (states) => {
      const { paths, result } = plan(m, states)
      return result.operations.every((op) => {
        const i = paths.indexOf(op.type === 'rename' || op.type === 'copy' ? op.source : op.path)
        if (i < 0) return op.type === 'remove' && op.path.startsWith(`${ORIGINAL_DIR}/`)
        const st = states[i] as State
        if (op.type === 'remove') return st.origin === 'created_by_installer' && st.base && st.current === 'shipped\n' && st.original === undefined
        if (op.type === 'write') return st.origin === 'preexisting' && st.base && st.current === 'shipped\n' && st.original !== undefined
        return false
      })
    }),
    // Every path leaves the base and the ledger; one with evidence is named in the output unless
    // it is the silent case: created by zstack-cli, recorded, and already gone from disk.
    settles: property(tuple(state, state), (states) => {
      const { paths, result } = plan(m, states)
      return paths.every((path, i) => {
        const st = states[i] as State
        const evidence = st.current !== undefined || st.base || st.origin !== undefined || st.original !== undefined
        return !result.baseFiles.has(path) && !result.ledger.has('file', path) &&
          (!evidence || result.output.includes(path) ||
            (st.origin === 'created_by_installer' && st.base && st.current === undefined && st.original === undefined))
      })
    }),
    // Not vacuous: a created, unchanged file is removed; a pre-existing one gets its original back.
    nonVacuous: property(constantFrom(0), () => {
      const created = plan(m, [{ current: 'shipped\n', base: true, origin: 'created_by_installer', original: undefined }]).result.operations
      const kept = plan(m, [{ current: 'shipped\n', base: true, origin: 'preexisting', original: 'mine\n' }]).result.operations
      return created.some((op) => op.type === 'remove') && kept.some((op) => op.type === 'write')
    }),
  }
}
