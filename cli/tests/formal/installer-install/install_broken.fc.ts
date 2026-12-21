// fast-check, broken variant: install relabels each managed file on every run (set, not
// record), so a second install marks the files the first one created as the consumer's and
// uninstall keeps them. The rewritten ledger fails `idempotent` first.
import type * as Install from '../../../src/installer/install'
import { main } from '../_lib/fc'
import { mutant } from '../_lib/mutant'
import { installProps } from './install.props'

await main(async () => installProps(await mutant<typeof Install>('src/installer/install.ts', [[
  "ledger.record(KIND_FILE, path, existsSync(join(root, path)) ? ORIGIN_PREEXISTING : 'created_by_installer')",
  "ledger.set(KIND_FILE, path, existsSync(join(root, path)) ? ORIGIN_PREEXISTING : 'created_by_installer')",
]])), 30)
