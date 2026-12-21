// fast-check, pass: the real planRetirement (see retire.props.ts).
import * as Retirement from '../../../src/installer/retirement'
import { main } from '../_lib/fc'
import { retireProps } from './retire.props'

await main(() => retireProps(Retirement))
