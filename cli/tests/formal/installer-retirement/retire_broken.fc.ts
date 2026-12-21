// fast-check, broken variant: a created file is removed whether or not it still matches the
// recorded base, so a consumer's edit to a retired playbook is deleted. `safe` must fail.
import type * as Retirement from '../../../src/installer/retirement'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { retireProps } from './retire.props'

await main(async () => retireProps(await mutant<typeof Retirement>('src/installer/retirement.ts', [['(matchesBase || current === undefined)', '(true || current === undefined)']])))
