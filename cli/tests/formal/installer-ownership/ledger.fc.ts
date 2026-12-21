// fast-check, pass: the real OwnershipLedger against a Map model (see ledger.props.ts).
import * as Ownership from '../../../src/installer/ownership'
import { main } from '../_lib/fc'
import { ledgerProps } from './ledger.props'

await main(() => ledgerProps(Ownership))
