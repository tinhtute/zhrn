// fast-check, broken variant: pick takes the last matching profile instead of the first,
// so an outer host wins over an inner one. `firstMatchWins` must fail.
import type * as Detect from '../../../src/runtime/detect'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { detectProps } from './detect.props'

await main(async () =>
  detectProps(
    await mutant<typeof Detect>('src/runtime/detect.ts', [
      ['const chosen = onAxis.find((profile) => matched.includes(profile.name))', 'const chosen = [...onAxis].reverse().find((profile) => matched.includes(profile.name))'],
    ]),
  ),
)
