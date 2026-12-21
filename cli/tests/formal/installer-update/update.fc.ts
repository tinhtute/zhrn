// fast-check, pass: the real update after the real install (see update.props.ts).
import * as Update from '../../../src/installer/update'
import { main } from '../_lib/fc'
import { updateProps } from './update.props'

await main(() => updateProps(Update), 30)
