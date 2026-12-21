// fast-check, pass variant: planMigration of the real cli/src/plan/migrate.ts.
// Run: (cd cli && bun --bun tests/formal/plan-migrate/migrate.fc.ts); exit 0 pass, 10 violation.
import * as migrate from '../../../src/plan/migrate'
import { main } from '../_lib/fc'
import { migrateProps } from './migrate.props'

await main(() => migrateProps(migrate))
