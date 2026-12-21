// fast-check, broken variant: record overwrites a row already present (last wins, not
// first), so a later install would relabel a consumer's file. `matchesModel` must fail.
import type * as Ownership from '../../../src/installer/ownership'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { ledgerProps } from './ledger.props'

await main(async () => ledgerProps(await mutant<typeof Ownership>('src/installer/ownership.ts', [['return this.origins.get(row) ?? (this.set(kind, name, origin), origin)', 'return (this.set(kind, name, origin), origin)']])))
