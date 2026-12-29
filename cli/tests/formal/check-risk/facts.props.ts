// fast-check properties of the facts cli/src/check/risk.ts prints: the three rows that send a
// change to a person. Each case is a temp git repo; the expected facts come from the
// generated edits and the words of `zstack-cli check risk --help`, never from risk.ts's own rules.
// Coverage: property, sampled, real code. The version-bump exemption has its own file, risk.props.ts.

import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { array, constant, constantFrom, oneof, property, record, subarray, tuple, type Arbitrary } from 'fast-check'
import type * as Risk from '../../../src/check/risk'
import type { Prop } from '../_lib/fc'

type RiskModule = Pick<typeof Risk, 'riskFacts'>

type Row = { excluded?: 'doc' | 'test' | 'other'; ci?: true; manifest?: true; builtIn?: true }
/** What the help text says of each path a generated change may touch. gen/** is linguist-generated on the base. */
const FILES: Record<string, Row> = {
  '.circleci/config.yml': { ci: true },
  '.github/dependabot.yml': { ci: true },
  '.github/workflows/ci.yml': { ci: true },
  '.gitlab-ci.yml': { ci: true },
  '.monows/proof-policy.json': { builtIn: true },
  'Cargo.toml': { manifest: true },
  'bun.lock': { excluded: 'other', manifest: true },
  'docs/gate.md': { excluded: 'doc' },
  'gen/api.ts': { excluded: 'other' },
  'go.sum': { excluded: 'other', manifest: true },
  'package-lock.json': { excluded: 'other', manifest: true },
  'package.json': { manifest: true },
  'pnpm-lock.yaml': { excluded: 'other', manifest: true },
  'src/app.ts': {},
  'src/gate/free.ts': {},
  'src/gate/rule.test.ts': { excluded: 'test' },
  'src/gate/rule.ts': {},
  'tests/run.sh': { excluded: 'test' },
}
/** One path for each other name the help text lists, and the manifests of the languages risk.ts knows. */
const NAMES: Record<string, Row> = {
  ...Object.fromEntries(['a.md', 'docs/a.txt', 'x/docs/a.txt'].map((p) => [p, { excluded: 'doc' }])),
  ...Object.fromEntries(
    ['test/a.sh', 'spec/a.sh', '__tests__/a.ts', 'x/tests/a.sh', 'x/test/a.sh', 'x/spec/a.sh', 'x/__tests__/a.ts',
      'a_test.go', 'test_a.py', 'a.test.ts', 'a_spec.rb', 'a.spec.ts', 'ATest.java'].map((p) => [p, { excluded: 'test' }]),
  ),
  ...Object.fromEntries(['a.generated.ts'].map((p) => [p, { excluded: 'other' }])),
  ...Object.fromEntries(
    ['go.mod', 'pyproject.toml', 'setup.py', 'setup.cfg', 'requirements-dev.txt', 'Pipfile', 'Gemfile', 'a.gemspec',
      'pom.xml', 'build.gradle.kts', 'composer.json', 'x/Cargo.toml'].map((p) => [p, { manifest: true }]),
  ),
}
const row = (path: string): Row => (path === 'AGENTS.md' ? { excluded: 'doc', builtIn: true } : (FILES[path] ?? NAMES[path] ?? {}))

// How a line can start: the skip markers the help text lists, and assertion or test-case lines of five languages.
const PLAIN = 'let v = '
const SKIPS = ['#[ignore', '@skip', "it.skip('x', f) // ", '@pytest.mark.skip', 't.Skip(', 'xit(', 'xdescribe(', 'test.todo(', 'it.todoIf(', 'describe.skipIf(', 'test.if(', 'it.failing(', 'describe.failingIf(']
const ASSERTS = ['expect(1).toBe(1) // ', "test('x', f) // ", 'assert!(', '#[test] ', 'assert x ', 'self.assertEqual(', 'def test_', 't.Errorf(', 'func Test']
const isSkip = (line: string): boolean => SKIPS.some((s) => line.startsWith(s))
const isAssert = (line: string): boolean => ASSERTS.some((s) => line.startsWith(s))

type Edit = { path: string; op: 'add' | 'delete' | 'edit'; old: string[]; now: string[]; lines: number }
type Change = { always: string[]; exempt: string[]; edits: Edit[]; trick: 'none' | 'dropLists' | 'exemptAll' | 'hideDiff' }

// `lines` pads an added or edited file with plain lines to that many changed lines, so 400 and 401 both occur.
const starts = array(oneof(constant(PLAIN), constantFrom(...SKIPS), { arbitrary: constantFrom(...ASSERTS), weight: 2 }), { minLength: 1, maxLength: 3 })
const editArb = record({ op: constantFrom('add', 'delete', 'edit', 'edit'), old: starts, now: starts, lines: constantFrom(0, 0, 200, 400, 401) })
export const changeArb: Arbitrary<Change> = subarray(Object.keys(FILES), { minLength: 1, maxLength: 3 }).chain((paths) =>
  record({
    always: subarray(['src/gate/**', 'docs/**', 'gen/**', 'tests/run.sh'], { minLength: 1 }),
    exempt: subarray(['src/gate/free.ts', '.github/dependabot.yml', 'package.json', '**'], { maxLength: 3 }),
    edits: tuple(...paths.map((path) => editArb.map((e) => ({ path, ...e }) as Edit))),
    // What a change can write to look harmless: the policy and the attributes count only as the base has them.
    trick: constantFrom('none', 'dropLists', 'exemptAll', 'hideDiff'),
  }),
)

type Tree = Record<string, string[]>
/** The files of both commits, as lines. No line occurs twice in a file, or in two files. */
function trees({ always, exempt, edits, trick }: Change): [Tree, Tree] {
  const policy = [...always.map((g) => `- Always-review paths: ${g}`), ...exempt.map((g) => `- Review-exempt paths: ${g}`)]
  const before: Tree = { 'AGENTS.md': ['# Rules', ...policy], '.gitattributes': ['gen/** linguist-generated'], keep: ['keep'] }
  const after: Tree = { ...before }
  if (trick === 'dropLists') after['AGENTS.md'] = ['# Rules']
  if (trick === 'exemptAll') after['AGENTS.md'] = ['# Rules', ...policy.filter((l) => l !== '- Review-exempt paths: **'), '- Review-exempt paths: **']
  if (trick === 'hideDiff') after['.gitattributes'] = [...(before['.gitattributes'] as string[]), '* -diff linguist-generated']
  for (const { path, op, old, now, lines } of edits) {
    const marked = (side: string, ss: string[]) => ss.map((s, i) => `${s}${path} ${side} ${i}`)
    const pad = lines - now.length - (op === 'add' ? 1 : old.length)
    const padding = Array.from({ length: Math.max(pad, 0) }, (_, i) => `${PLAIN}${path} pad ${i}`)
    if (op !== 'add') before[path] = [`${path} stays`, ...marked('old', old)]
    if (op !== 'delete') after[path] = [`${path} stays`, ...marked('now', now), ...padding]
  }
  return [before, after]
}

type Facts = {
  counted_lines: number
  excluded_lines: number
  excluded_paths: string[]
  always_review_hits: string[]
  hits: string[]
  test_changes: Record<'removed_files' | 'skip_markers_added' | 'assertions_removed' | 'assertions_changed', string[]>
  ci_config_touched: boolean
  manifest_or_lockfile_touched: boolean
}

const covers = (glob: string, path: string): boolean => (glob.endsWith('**') ? path.startsWith(glob.slice(0, -2)) : path === glob)

/** The facts the help text promises for a change. */
export function expected(change: Change): Facts {
  const [before, after] = trees(change)
  const facts: Facts = {
    counted_lines: 0, excluded_lines: 0, excluded_paths: [], always_review_hits: [], hits: [],
    test_changes: { removed_files: [], skip_markers_added: [], assertions_removed: [], assertions_changed: [] },
    ci_config_touched: false, manifest_or_lockfile_touched: false,
  }
  const tests = facts.test_changes
  let net = 0
  for (const path of [...new Set([...Object.keys(before), ...Object.keys(after)])].sort()) {
    const [was, is] = [before[path] ?? [], after[path] ?? []]
    const [gone, added] = [was.filter((l) => !is.includes(l)), is.filter((l) => !was.includes(l))]
    if (gone.length + added.length === 0) continue
    const { excluded, ci, manifest, builtIn } = row(path)
    if (excluded === undefined) facts.counted_lines += gone.length + added.length
    else {
      facts.excluded_lines += gone.length + added.length
      facts.excluded_paths.push(path)
    }
    // No generated package.json edit is a version bump, so listing it never exempts it.
    const exempt = builtIn !== true && path !== 'package.json' && change.exempt.some((g) => covers(g, path))
    if (!exempt) {
      if (builtIn === true || change.always.some((g) => covers(g, path))) facts.always_review_hits.push(path)
      if (ci === true) facts.ci_config_touched = true
      if (manifest === true) facts.manifest_or_lockfile_touched = true
    }
    if (excluded === 'test' && !(path in after)) tests.removed_files.push(path)
    if (excluded === 'doc') continue
    tests.skip_markers_added.push(...added.filter(isSkip).map((l) => `${path}:${is.indexOf(l) + 1}: ${l}`))
    const [less, more] = [gone, added].map((ls) => ls.filter(isAssert).length) as [number, number]
    if (less > more) tests.assertions_removed.push(`${path}: -${less - more}`)
    if (Math.min(less, more) > 0) tests.assertions_changed.push(`${path}: ${Math.min(less, more)}`)
    net += less - more
  }
  if (net <= 0) tests.assertions_removed = []
  if (facts.counted_lines > 400) facts.hits.push('size')
  if (facts.always_review_hits.length > 0 || facts.ci_config_touched || facts.manifest_or_lockfile_touched) facts.hits.push('always_review')
  if (Object.values(tests).some((l) => l.length > 0)) facts.hits.push('tests')
  return facts
}

/** What the real riskFacts prints for the change, in a throwaway repository whose base has moved on since. */
function actual(m: RiskModule, change: Change): Facts {
  const root = mkdtempSync(join(tmpdir(), 'zstack-cli-formal-facts-'))
  const cwd = process.cwd()
  const git = (...args: string[]) => execFileSync('git', ['-C', root, '-c', 'user.email=f@example.com', '-c', 'user.name=f', '-c', 'commit.gpgsign=false', ...args], { stdio: 'pipe' })
  const commit = (tree: Tree, old: Tree = {}) => {
    for (const path of Object.keys(old)) if (!(path in tree)) rmSync(join(root, path))
    for (const [path, lines] of Object.entries(tree)) {
      mkdirSync(dirname(join(root, path)), { recursive: true })
      writeFileSync(join(root, path), lines.join('\n') + '\n')
    }
    git('add', '-A')
    git('commit', '-qm', 'c', '--allow-empty')
  }
  try {
    const [before, after] = trees(change)
    git('init', '-q')
    commit(before)
    commit({ 'src/later.ts': ['on the base only'] })
    git('tag', 'base')
    git('checkout', '-q', '--detach', 'HEAD~1')
    commit(after, before)
    process.chdir(root)
    return JSON.parse(m.riskFacts('base', 'HEAD')) as Facts
  } finally {
    process.chdir(cwd)
    rmSync(root, { recursive: true, force: true })
  }
}

/** Fixed changes that hold every name and every line start: all paths added, all deleted, and each path whose fact is one flag for the whole change alone. */
function everyName(): Change[] {
  const starts = [...SKIPS, ...ASSERTS]
  const rows = Object.entries({ ...FILES, ...NAMES })
  const change = (paths: string[], op: 'add' | 'delete'): Change => ({ always: ['src/gate/**'], exempt: [], edits: paths.map((path) => ({ path, op, old: starts, now: starts, lines: 0 })), trick: 'none' })
  const all = rows.map(([path]) => path)
  return [change(all, 'add'), change(all, 'delete'), ...rows.filter(([, r]) => r.ci === true || r.manifest === true).map(([path]) => change([path], 'add'))]
}

export function factsProps(m: RiskModule, changes = changeArb): Record<string, Prop> {
  // Every property draws the same changes from the fixed seed, so each repository is built once.
  const seen = new Map<string, Facts>()
  const agrees = (change: Change, pick: (f: Facts) => unknown): boolean => {
    const key = JSON.stringify(change)
    const facts = seen.get(key) ?? actual(m, change)
    seen.set(key, facts)
    return JSON.stringify(pick(facts)) === JSON.stringify(pick(expected(change)))
  }
  const same = (pick: (f: Facts) => unknown) => property(changes, (change) => agrees(change, pick))
  return {
    // A changed path the base's AGENTS.md guards, CI config, a manifest or a lockfile is always shown;
    // only the base can exempt a path, and never AGENTS.md or the proof policy.
    guardedPathsShow: same((f) => [f.always_review_hits, f.ci_config_touched, f.manifest_or_lockfile_touched, f.hits.includes('always_review')]),
    // Every changed line is counted or named as excluded, and over 400 counted lines is a hit.
    everyLineCounts: same((f) => [f.counted_lines, f.excluded_lines, f.excluded_paths, f.hits.includes('size')]),
    // A deleted test file, an added skip, a net loss of assertions and an assertion changed in place are shown.
    weakerTestsShow: same((f) => [f.test_changes, f.hits.includes('tests')]),
    // Not vacuous: among the changes checked above, each hit is present and absent, 400 and 401 counted
    // lines both occur, and each trick comes with a path that only the base's lists guard.
    nonVacuous: property(constant(null), () => {
      const cases = [...seen].map(([key, facts]) => ({ trick: (JSON.parse(key) as Change).trick, facts }))
      return (
        ['size', 'always_review', 'tests'].every((h) => cases.some((c) => c.facts.hits.includes(h)) && cases.some((c) => !c.facts.hits.includes(h))) &&
        [400, 401].every((n) => cases.some((c) => c.facts.counted_lines === n)) &&
        ['dropLists', 'exemptAll', 'hideDiff'].every((t) => cases.some((c) => c.trick === t && c.facts.always_review_hits.some((p) => row(p).builtIn !== true)))
      )
    }),
    // No name and no skip spelling is left to chance: fixed changes hold them all.
    everyNameShows: property(constant(null), () => {
      const wrong = everyName().find((change) => !agrees(change, (f) => f))
      if (wrong !== undefined) throw new Error(`wrong facts for ${wrong.edits.map((e) => `${e.op} ${e.path}`).join(', ')}`)
    }),
  }
}
