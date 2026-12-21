// fast-check, broken variant: uninstall never restores the saved original, so a
// .gitattributes without a final newline comes back with one. `roundTrip` must fail.
import type * as Consumer from '../../../src/installer/consumer'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { attributesProps } from './attributes.props'

await main(async () => attributesProps(await mutant<typeof Consumer>('src/installer/consumer.ts', [['const restoresOriginal = originalText !== undefined &&', 'const restoresOriginal = false &&']])), 60)
