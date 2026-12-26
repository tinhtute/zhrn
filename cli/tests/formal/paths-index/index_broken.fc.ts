// fast-check, broken variants of paths/index.ts, each caught on its own: the literal compare
// ignores case, so the escaped glob "a" also matches "A" (`escapedOnlySelf`); an unknown class
// name is matched instead of refused (`refusesLibc`).
import type * as Paths from '../../../src/paths/index'
import { mainMutants } from '../_lib/mutant'
import { indexProps } from './index.props'

await mainMutants<typeof Paths>(
  'src/paths/index.ts',
  [
    ['if (c !== sc) return NOMATCH', 'if (c.toLowerCase() !== sc.toLowerCase()) return NOMATCH'],
    ['if (!CLASS_NAMES.has(name))', 'if (false)'],
  ],
  indexProps,
  2000,
)
