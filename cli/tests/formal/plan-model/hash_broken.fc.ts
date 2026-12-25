// fast-check, broken variants: model.ts leaves until or a role out of the hash, or hashes the Goal as a UTF-8 reader sees it.
import type * as Model from '../../../src/plan/model'
import { mainMutants } from '../_lib/mutant'
import { hashProps } from './hash.props'

await mainMutants<typeof Model>('src/plan/model.ts', [
  ['until: ${contract.until}', 'until: '],
  ['${contract.decides} ${contract.accepts}', '${contract.accepts}'],
  ['${contract.decides} ${contract.accepts}', '${contract.decides}'],
  ['${goal.bytes}', "${Buffer.from(goal.bytes, 'latin1').toString('utf8')}"],
], hashProps, 300)
