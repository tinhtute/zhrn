// fast-check, broken variant: model.ts lets a section run past the next heading.
// `entriesMatchLines` must fail.
import type * as Model from '../../../src/plan/model'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { modelProps } from './model.props'

await main(async () => modelProps(await mutant<typeof Model>('src/plan/model.ts', [['inside = line === heading', 'inside ||= line === heading']])))
