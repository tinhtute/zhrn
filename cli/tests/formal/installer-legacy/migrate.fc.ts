// fast-check, pass: the real legacy migration (see migrate.props.ts).
import * as Legacy from '../../../src/installer/legacy'
import { main } from '../_lib/fc'
import { migrateProps } from './migrate.props'

await main(() => migrateProps(Legacy))
