// fast-check, broken variants: model.ts leaves until or a role out of the hash, or hashes the Goal as a UTF-8 reader sees it.
// Each mutant must fail on its own, so this exits 10 only when every one does.
import type * as Model from '../../../src/plan/model'
import { EXIT_PASS, EXIT_VIOLATION, runProps } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import type { Mutation } from '../_lib/source'
import { hashProps } from './hash.props'

const MUTATIONS: Mutation[] = [
  ['until: ${contract.until}', 'until: '],
  ['${contract.decides} ${contract.accepts}', '${contract.accepts}'],
  ['${contract.decides} ${contract.accepts}', '${contract.decides}'],
  ['${goal.bytes}', "${Buffer.from(goal.bytes, 'latin1').toString('utf8')}"],
]
for (const mutation of MUTATIONS) {
  if ((await runProps(hashProps(await mutant<typeof Model>('src/plan/model.ts', [mutation])), 300)) !== EXIT_VIOLATION) {
    console.log(`not caught: ${mutation[1]}`)
    process.exit(EXIT_PASS)
  }
}
process.exit(EXIT_VIOLATION)
