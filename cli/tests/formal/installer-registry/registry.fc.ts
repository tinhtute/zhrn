// fast-check, pass: the real registry (see registry.props.ts).
import * as Registry from '../../../src/installer/registry'
import { main } from '../_lib/fc'
import { registryProps } from './registry.props'

await main(() => registryProps(Registry), 100)
