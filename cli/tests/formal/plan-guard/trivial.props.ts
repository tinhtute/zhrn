// fast-check properties of R7 (cli/src/plan/guard.ts proofIsTrivial), written against the
// module so the pass check runs them on the real file and the broken check on a mutant of it.
// Coverage: property, sampled, real code. The reference is a POSIX sh evaluator for
// `&&`, `||` and `;` over no-op atoms and one real command that may pass or fail.

import { array, constantFrom, property, tuple } from 'fast-check'
import type * as Guard from '../../../src/plan/guard'
import type { Prop } from '../_lib/fc'

type M = Pick<typeof Guard, 'proofIsTrivial'>
type Cmd = [string, [string, string][]]

const atom = constantFrom('true', ':', 'exit 0', 'echo hi', 'printf x', 'REAL')
const conn = constantFrom(' && ', ' || ', '; ')
export const cmd = tuple(atom, array(tuple(conn, atom), { maxLength: 3 }))
export const render = ([first, rest]: Cmd): string => [first, ...rest.map(([c, a]) => c + a)].join('').replaceAll('REAL', 'bun test')

/** True when some outcome of the real commands makes the whole list exit non-zero. */
export function canFail([first, rest]: Cmd): boolean {
  const reals = [first, ...rest.map((r) => r[1])].filter((a) => a === 'REAL').length
  for (let mask = 0; mask < 1 << reals; mask++) {
    let k = 0
    const run = (a: string): number => (a === 'REAL' ? (mask >> k++) & 1 : 0)
    const skip = (a: string): void => {
      if (a === 'REAL') k++
    }
    // sh: `;` ends a list; `&&` and `||` have equal precedence and group left; the status is the last one run.
    let status = run(first)
    for (const [c, a] of rest) {
      if (c === '; ') status = run(a)
      else if (c === ' && ') status === 0 ? (status = run(a)) : skip(a)
      else status !== 0 ? (status = run(a)) : skip(a)
    }
    if (status !== 0) return true
  }
  return false
}

export function trivialProps(m: M): Record<string, Prop> {
  return {
    // Sound: a proof R7 calls trivial can never fail.
    sound: property(cmd, (c) => !m.proofIsTrivial(render(c)) || !canFail(c)),
    // Complete (r7-gap, fixed in plan pilot-fixes): a proof that can never fail is trivial, even when it runs a real command.
    complete: property(cmd, (c) => m.proofIsTrivial(render(c)) === !canFail(c)),
    // Non-vacuous: the generator reaches both trivial and real proofs.
    nonVacuous: property(array(cmd, { minLength: 50, maxLength: 50 }), (batch) => batch.some((c) => m.proofIsTrivial(render(c))) && batch.some((c) => canFail(c))),
  }
}

/** The r7-gap repro, kept under its old name: `complete` is now in trivialProps, so in the pass check. */
export function completeProps(m: M): Record<string, Prop> {
  return { complete: trivialProps(m)['complete'] as Prop }
}
