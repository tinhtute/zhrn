// fast-check, broken variants: may-merge.ts lets a pull request through with one check gone. `allowedOnlyWithAll` must fail for each.
import type * as MayMerge from '../../../src/pr/may-merge'
import { mainMutants } from '../_lib/mutant'
import { mayMergeProps } from './may-merge.props'

await mainMutants<typeof MayMerge>('src/pr/may-merge.ts', [
  ["last?.mode === 'full'", 'last !== null'],
  ["last.judge === 'independent'", 'last.judge !== null'],
  ['every((path) => own.includes(path))', 'every(() => true)'],
  ['if (open !== undefined)', 'if (false)'],
  ["status !== 'done'", "status === 'changes'"],
  ["!classes.includes('integration')", 'false'],
  ['if (!classes.some(', 'if (false && classes.some('],
  ["contract?.until !== 'merged' && contract?.until !== 'live'", 'contract === null'],
  ["(['goal', 'deploy', 'accept'] as const)", "(['goal', 'accept'] as const)"],
  ['diff)?.length !== 0', 'diff) === undefined'],
  ['if (problem !== null)', 'if (false)'],
  ["last?.mode === 'full'", "last !== null && (fix || last?.mode === 'full')"],
  ["if (fix && contract?.until === 'live')", 'if (false)'],
  ['judged.length === 0 || fix', 'judged.length === 0'],
  ['if (judged.length === 0 || fix) return missing', 'if (fix) return []'],
], mayMergeProps, 2000)
