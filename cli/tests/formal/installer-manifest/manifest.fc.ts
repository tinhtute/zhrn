// fast-check, pass: the real manifest codec (see manifest.props.ts).
import * as Manifest from '../../../src/installer/manifest'
import { main } from '../_lib/fc'
import { manifestProps } from './manifest.props'

await main(() => manifestProps(Manifest))
