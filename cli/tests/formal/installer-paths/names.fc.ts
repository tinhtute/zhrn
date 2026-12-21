// fast-check, pass: the real original-file naming (see names.props.ts).
import * as Paths from '../../../src/installer/paths'
import { main } from '../_lib/fc'
import { namesProps } from './names.props'

await main(() => namesProps(Paths))
