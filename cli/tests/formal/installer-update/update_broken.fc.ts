// fast-check, broken variant: the edited-block refusal is gone, so update overwrites a
// consumer's edit inside the AGENTS.md block. `refusesEditedBlock` must fail.
import type * as Update from '../../../src/installer/update'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { updateProps } from './update.props'

await main(async () => updateProps(await mutant<typeof Update>('src/installer/update.ts', [['if (!force && currentBlock !== undefined && recordedBlock', 'if (false && currentBlock !== undefined && recordedBlock']])), 30)
