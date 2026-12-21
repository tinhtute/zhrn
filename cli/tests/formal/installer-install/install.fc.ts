// fast-check, pass: the real install (see install.props.ts).
import * as Install from '../../../src/installer/install'
import { main } from '../_lib/fc'
import { installProps } from './install.props'

await main(() => installProps(Install), 30)
