// fast-check properties of the consumer wiring (cli/src/installer/consumer.ts): the plan
// merge attribute in .gitattributes goes in and comes out byte for byte through the real
// transaction engine, a consumer edit made in between survives, and every hook zstack-cli writes
// is recognised as zstack-cli's. Coverage: property, sampled, real code and real file system.

import { constantFrom, oneof, property, constant, string } from 'fast-check'
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type * as Consumer from '../../../src/installer/consumer'
import { OwnershipLedger } from '../../../src/installer/ownership'
import { executeTransaction } from '../../../src/transaction/plan'
import type { Prop } from '../_lib/fc'

type ConsumerModule = Pick<typeof Consumer, 'attributeInstallOperations' | 'attributeUninstallOperations' | 'isZhrnHook' | 'hookScript' | 'PLAN_HOOKS'>

const LINE = '.monows/plans/**/*.md merge=zhrn-plan'
const before = oneof(constant(undefined), constantFrom('', '*.png binary', '*.png binary\n', '\n\n*.png binary\n\n\n', `${LINE}\n`, `a\n${LINE}`, '*.png binary\r\n', '  \n'))

function read(root: string): string | undefined {
  const path = join(root, '.gitattributes')
  return existsSync(path) ? readFileSync(path, 'latin1') : undefined
}

function originals(root: string): string[] {
  const dir = join(root, '.zhrn', 'base', 'original')
  return existsSync(dir) ? readdirSync(dir) : []
}

/** Install the attribute, optionally edit, uninstall it; the ledger stays in memory as install keeps it. */
function cycle(m: ConsumerModule, start: string | undefined, edit?: (text: string) => string) {
  const root = mkdtempSync(join(tmpdir(), 'zstack-cli-formal-attr-'))
  if (start !== undefined) writeFileSync(join(root, '.gitattributes'), start)
  const ledger = OwnershipLedger.empty()
  executeTransaction(root, m.attributeInstallOperations(root, ledger).operations)
  const installed = read(root)
  if (edit !== undefined && installed !== undefined) writeFileSync(join(root, '.gitattributes'), edit(installed))
  executeTransaction(root, m.attributeUninstallOperations(root, ledger).operations)
  return { root, installed, after: read(root), ledger }
}

export function attributesProps(m: ConsumerModule): Record<string, Prop> {
  return {
    // install → uninstall restores .gitattributes byte for byte (or its absence) and leaves no saved original or ledger row.
    roundTrip: property(before, (start) => {
      const { root, installed, after, ledger } = cycle(m, start)
      return installed !== undefined && installed.split(/\r?\n/).includes(LINE) && after === start &&
        originals(root).length === 0 && !ledger.has('gitattributes', LINE) && !ledger.has('file', '.gitattributes')
    }),
    // A line the consumer adds after install survives uninstall; the attribute line zstack-cli added does not.
    keepsEdits: property(before, string({ minLength: 1, maxLength: 6 }).filter((s) => !/[\r\n]/.test(s) && s.trim() !== LINE), (start, extra) => {
      const { after } = cycle(m, start, (text) => `${text}${text.endsWith('\n') ? '' : '\n'}edit ${extra}\n`)
      const ours = start === undefined || !start.split(/\r?\n/).some((l) => l.trim() === LINE)
      return after !== undefined && after.includes(`edit ${extra}\n`) && (!ours || !after.split('\n').some((l) => l.trim() === LINE))
    }),
    // Every hook script zstack-cli writes is one isZhrnHook claims; a script without the marker is not.
    hooks: property(constantFrom(...m.PLAN_HOOKS), string({ maxLength: 40 }), (name, other) =>
      m.isZhrnHook(m.hookScript(name)) && (other.includes('# zhrn-managed plan hook') || !m.isZhrnHook(other))),
    // Not vacuous: a pre-existing file with no final newline is the case only the saved original can restore.
    nonVacuous: property(constant('*.png binary'), (start) => {
      const { installed, after } = cycle(m, start)
      return installed === `${start}\n${LINE}\n` && after === start
    }),
  }
}
