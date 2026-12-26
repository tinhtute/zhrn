// fast-check, broken variants of risk.ts: each one hides something from the reviewer, and the
// property named beside it must fail on its own. A failure is not shrunk: each step costs a git repo.
import { noShrink } from 'fast-check'
import type * as Risk from '../../../src/check/risk'
import type { Prop } from '../_lib/fc'
import { mainMutants } from '../_lib/mutant'
import type { Mutation } from '../_lib/source'
import { changeArb, factsProps } from './facts.props'

const MUTANTS: [caughtBy: string, mutation: Mutation][] = [
  // The policy is read from the change's own AGENTS.md.
  ['guardedPathsShow', ['`${baseRef}:AGENTS.md`', '`${sha}:AGENTS.md`']],
  // An exempt list reaches AGENTS.md and the proof policy.
  ['guardedPathsShow', ['!BUILT_IN.includes(p) && anyGlob(exempt, p)', 'anyGlob(exempt, p)']],
  // The generated mark is read from the change.
  ['everyLineCounts', ['`--source=${baseRef}`', '`--source=${sha}`']],
  // A generated file is never held against the guarded paths.
  ['guardedPathsShow', ['if (isExempt(p)) return', 'if (isExempt(p) || generated.has(p)) return']],
  // 401 lines pass.
  ['everyLineCounts', ['counted > SIZE_LIMIT', 'counted > SIZE_LIMIT + 1']],
  // One kind of test directory is not known.
  ['everyNameShows', ["'spec/*', ", '']],
  // One removed assertion goes unreported.
  ['weakerTestsShow', ['if (aDel > aAdd) asserts', 'if (aDel > aAdd + 1) asserts']],
  // A deleted test file goes unreported.
  ['weakerTestsShow', ["'--diff-filter=D'", "'--diff-filter=A'"]],
]

let next = 0
await mainMutants<typeof Risk>(
  'src/check/risk.ts',
  MUTANTS.map(([, mutation]) => mutation),
  (m) => {
    const name = (MUTANTS[next++] as (typeof MUTANTS)[number])[0]
    return { [name]: factsProps(m, noShrink(changeArb))[name] as Prop }
  },
  80,
)
