// fast-check, pass: the real consumer wiring (see attributes.props.ts).
import * as Consumer from '../../../src/installer/consumer'
import { main } from '../_lib/fc'
import { attributesProps } from './attributes.props'

await main(() => attributesProps(Consumer), 60)
