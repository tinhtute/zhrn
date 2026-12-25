// fast-check, broken variants: verbs.ts with close's lane rule removed, so a high-risk plan closes on a
// `--mode gate` approval (`safety` must fail), or with next naming one phase, a blocked one, or none beside a
// blocked one (`listsReady` must fail).
import type * as Verbs from '../../../src/plan/verbs'
import { mainMutants } from '../_lib/mutant'
import { verbsProps } from './verbs.props'

await mainMutants<typeof Verbs>('src/plan/verbs.ts', [
  ['if (!laneOk(block, name)) return refuse(', 'if (false) return refuse('],
  ['const words = ready.map(', 'const words = ready.slice(0, 1).map('],
  ['const ready = waitsForNothing.filter((ph) => !isBlocked(block, ph.name))', 'const ready = waitsForNothing'],
  ['if (ready.length === 0) {', 'if (ready.length < waitsForNothing.length) {'],
], verbsProps, 100)
