// fast-check properties of `zstack-cli git group` (cli/src/git/group.ts groupLines/kindOf),
// written against the module so the pass check runs them on the real file and the
// broken check on a mutant of it. Coverage: property, sampled, real code.

import { asyncProperty, constant, constantFrom, property, sample, shuffledSubarray, tuple, uniqueArray, type Arbitrary } from 'fast-check'
import type * as Group from '../../../src/git/group'
import { SEED, type Prop } from '../_lib/fc'

type GroupModule = Pick<typeof Group, 'groupLines' | 'kindOf'>

/** Small pools on purpose: a test and its source often land in the same stage. */
const DIRS = ['', 'src/', 'pkg/lib/', 'tests/', 'a/__tests__/', '.claude/', 'x/.claude/']
const NAMES = [
  'package.json', 'yarn.lock', 'requirements-dev.txt', 'Cargo.toml',
  'x.ts', 'x.test.ts', 'x.spec.ts', 'x_test.go', 'x.go', 'test_x.py', 'x.py',
  'README.md', 'notes.txt', 'caf\u00e9.ts',
]
const DEPS = new Set(['package.json', 'yarn.lock', 'requirements-dev.txt', 'Cargo.toml'])
const path: Arbitrary<string> = tuple(constantFrom(...DIRS), constantFrom(...NAMES)).map(([d, n]) => d + n)
const stage: Arbitrary<string[]> = uniqueArray(path, { maxLength: 12 })

const base = (p: string) => p.slice(p.lastIndexOf('/') + 1)
const dir = (p: string) => p.slice(0, p.lastIndexOf('/') + 1)
const TESTS: Record<string, string> = { 'x.test.ts': 'x.ts', 'x.spec.ts': 'x.ts', 'x_test.go': 'x.go', 'test_x.py': 'x.py' }

export function groupProps(m: GroupModule): Record<string, Prop> {
  return {
    // The output depends on the set of staged files, never on the order git lists them in.
    orderFree: property(stage.chain((s) => tuple(constantFrom(s), shuffledSubarray(s, { minLength: s.length, maxLength: s.length }))), ([s, p]) =>
      JSON.stringify(m.groupLines(s)) === JSON.stringify(m.groupLines(p)),
    ),
    // One "<kind>: <file>" line per staged file, sorted bytewise (LC_ALL=C sort).
    oneLineEach: property(stage, (s) => {
      const out = m.groupLines(s)
      const files = out.map((l) => l.slice(l.indexOf(': ') + 2)).sort()
      const sorted = [...out].sort((a, b) => Buffer.compare(Buffer.from(a, 'latin1'), Buffer.from(b, 'latin1')))
      return JSON.stringify(files) === JSON.stringify([...s].sort()) && JSON.stringify(sorted) === JSON.stringify(out)
    }),
    // A manifest or lockfile is deps wherever it sits (the deps table matches the basename).
    depsByBasename: property(stage, (s) => s.every((f) => !DEPS.has(base(f)) || m.kindOf(f, new Set(s)) === 'deps')),
    // A co-located test (not under a tests dir or .claude) is code when its source is staged beside it, test otherwise.
    testFollowsSource: property(stage, (s) => {
      const present = new Set(s)
      return s.every((f) => {
        const src = TESTS[base(f)]
        if (src === undefined || /(^|\/)(tests|__tests__|\.claude)\//.test(f)) return true
        // `test_*.py` matches the whole path, as the shell case did: only a root-level test_x.py is test-named.
        if (base(f) === 'test_x.py' && f !== 'test_x.py') return m.kindOf(f, present) === 'code'
        const want = present.has(dir(f) + src) || present.has(src) ? 'code' : 'test'
        return m.kindOf(f, present) === want
      })
    }),
    // Not vacuous: over the 200 stages this seed generates, every kind appears and a test is grouped as code at least once.
    // (sample is async in fast-check 5, hence the async property; it runs on one fixed batch.)
    nonVacuous: asyncProperty(constant(null), async () => {
      const batch = await sample(stage, { seed: SEED, numRuns: 200 })
      const kinds = new Set(batch.flatMap((s) => m.groupLines(s).map((l) => l.slice(0, l.indexOf(':')))))
      const coLocated = batch.some((s) => s.some((f) => TESTS[base(f)] !== undefined && !/(tests|__tests__|\.claude)\//.test(f) && m.kindOf(f, new Set(s)) === 'code'))
      return ['deps', 'config', 'test', 'docs', 'code'].every((k) => kinds.has(k)) && coLocated
    }) as unknown as Prop,
  }
}
