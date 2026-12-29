import { describe, expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { exemptGlobs, raiseLane, reviewGlobs } from '../../../src/plan/guard'
import { CLI_ROOT, FIXTURES, dropHits, replayEnv, zhrnCheckRisk } from './replay'

// Golden parity for `zstack-cli check risk` against the retired risk-facts script's recipe cases
// (cli/tests/fixtures/check/risk-facts-cases). The 30 real-history cases need full
// history and replay through tests/replay/risk-history.ts instead.
// Named differences, and the only ones allowed:
//   1. the `"hits": [...]` line, new in zstack-cli (R3), is dropped before comparing stdout;
//   2. case `help` prints zstack-cli's own help, so it asserts rc 0 and the zstack-cli usage line;
//   3. stderr carries the prefix `zstack-cli check risk` where the script said its own name;
//   4. a usage error is effect/cli's.

interface RecipeCase {
  name: string
  recipe: string | null
  cwd: 'repo' | 'outside'
  env: Record<string, string>
  argv: string[]
  stdout: string
  stderr: string
  rc: number
}

const USAGE = 'error: Missing required argument: head\nusage: zstack-cli check risk [flags] <base> <head>\nsee `zstack-cli check risk --help`\n'
const CASES_DIR = join(FIXTURES, 'risk-facts-cases')
const cases = readdirSync(CASES_DIR)
  .filter((f) => f.endsWith('.json'))
  .sort()
  .map((f) => JSON.parse(readFileSync(join(CASES_DIR, f), 'utf8')) as RecipeCase)

function sandbox(): { tmp: string; repo: string } {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'zstack-cli-risk-')))
  const repo = join(tmp, 'repo')
  mkdirSync(repo)
  return { tmp, repo }
}

function replay(c: RecipeCase) {
  const { tmp, repo } = sandbox()
  try {
    const env = replayEnv(Object.fromEntries(Object.entries(c.env).map(([k, v]) => [k, v.replaceAll('<TMP>', tmp)])))
    if (c.recipe !== null) {
      const r = spawnSync('bash', [join(FIXTURES, c.recipe)], { cwd: tmp, env: { ...env, REPO: repo }, encoding: 'utf8' })
      if (r.status !== 0) throw new Error(`recipe ${c.recipe} failed: ${r.stderr}`)
    }
    const got = zhrnCheckRisk(c.argv, c.cwd === 'repo' ? repo : tmp, env)
    return { ...got, stdout: got.stdout.replaceAll(tmp, '<TMP>'), stderr: got.stderr.replaceAll(tmp, '<TMP>') }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

describe('zstack-cli check risk: risk-facts golden parity', () => {
  test('the recipe goldens are present', () => {
    expect(cases.length).toBe(29)
  })

  for (const c of cases) {
    if (c.name === 'risk-facts-cases/help') continue
    test(c.name, () => {
      const got = replay(c)
      expect(dropHits(got.stdout)).toBe(c.stdout)
      expect(got.rc).toBe(c.rc)
      expect(got.stderr).toBe(c.name === 'risk-facts-cases/missingarg' ? USAGE : c.stderr.replace(/^risk-facts[.]sh:/, 'zstack-cli check risk:'))
    }, 20000)
  }

  test('help (named exception): zstack-cli help, rc 0', () => {
    const c = cases.find((x) => x.name === 'risk-facts-cases/help') as RecipeCase
    expect(c.rc).toBe(0)
    for (const flag of ['--help', '-h']) {
      const got = replay({ ...c, argv: [flag] })
      expect(got.rc).toBe(0)
      expect(got.stdout).toContain('zstack-cli check risk [flags] <base> <head>')
    }
  })
})

function g(repo: string, ...args: string[]) {
  const r = spawnSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { env: replayEnv(), encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`)
}

function writeFile(repo: string, path: string, text: string | Uint8Array) {
  mkdirSync(dirname(join(repo, path)), { recursive: true })
  writeFileSync(join(repo, path), text)
}

describe('zstack-cli check risk: hits and the R1 Always-review line', () => {
  test('R1: a diff touching only check-risk.md hits Always-review under this repo AGENTS.md', () => {
    const { tmp, repo } = sandbox()
    try {
      g(repo, 'init', '-q', '-b', 'main')
      writeFile(repo, 'AGENTS.md', readFileSync(join(CLI_ROOT, '..', 'AGENTS.md'), 'utf8'))
      writeFile(repo, 'skills/stages/check/references/check-risk.md', '# Risk\n')
      g(repo, 'add', '-A')
      g(repo, 'commit', '-q', '-m', 'base')
      g(repo, 'checkout', '-q', '-b', 'change')
      writeFile(repo, 'skills/stages/check/references/check-risk.md', '# Risk\n\nchanged\n')
      g(repo, 'commit', '-qam', 'change')
      const got = zhrnCheckRisk(['main', 'change'], repo, replayEnv())
      expect(got.rc).toBe(0)
      const facts = JSON.parse(got.stdout)
      expect(facts.counted_lines).toBe(0)
      expect(facts.always_review_hits).toEqual(['skills/stages/check/references/check-risk.md'])
      expect(facts.hits).toEqual(['always_review'])
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  }, 20000)

  test('R3: over 400 counted lines yields a size hit; 400 does not', () => {
    for (const [n, hits] of [[401, ['size']], [400, []]] as const) {
      const { tmp, repo } = sandbox()
      try {
        g(repo, 'init', '-q', '-b', 'main')
        writeFile(repo, 'AGENTS.md', '# Agents\n')
        g(repo, 'add', '-A')
        g(repo, 'commit', '-q', '-m', 'base')
        g(repo, 'checkout', '-q', '-b', 'change')
        writeFile(repo, 'src/big.rs', Array.from({ length: n }, (_, i) => `${i}\n`).join(''))
        g(repo, 'add', '-A')
        g(repo, 'commit', '-q', '-m', 'change')
        const facts = JSON.parse(zhrnCheckRisk(['main', 'change'], repo, replayEnv()).stdout)
        expect(facts.counted_lines).toBe(n)
        expect(facts.hits).toEqual([...hits])
      } finally {
        rmSync(tmp, { recursive: true, force: true })
      }
    }
  }, 20000)

  test('hits keeps the fixed order size, always_review, tests', () => {
    const { tmp, repo } = sandbox()
    try {
      g(repo, 'init', '-q', '-b', 'main')
      writeFile(repo, 'AGENTS.md', '# Agents\n')
      writeFile(repo, 'tests/a_test.rs', '#[test]\nfn t() {}\n')
      g(repo, 'add', '-A')
      g(repo, 'commit', '-q', '-m', 'base')
      g(repo, 'checkout', '-q', '-b', 'change')
      g(repo, 'rm', '-q', 'tests/a_test.rs')
      writeFile(repo, 'src/big.rs', Array.from({ length: 450 }, (_, i) => `${i}\n`).join(''))
      writeFile(repo, '.github/workflows/ci.yml', 'on: push\n')
      g(repo, 'add', '-A')
      g(repo, 'commit', '-q', '-m', 'change')
      const facts = JSON.parse(zhrnCheckRisk(['main', 'change'], repo, replayEnv()).stdout)
      expect(facts.hits).toEqual(['size', 'always_review', 'tests'])
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  }, 20000)
})

const REPO_AGENTS = readFileSync(join(CLI_ROOT, '..', 'AGENTS.md'), 'utf8')
const lines = (n: number, text = ''): string => Array.from({ length: n }, (_, i) => `${text}${i}\n`).join('')

/** Commit `baseFiles` on main and `headFiles` on change (left checked out), then run `body`. */
function withChange(baseFiles: Record<string, string | Uint8Array>, headFiles: Record<string, string | Uint8Array>, body: (repo: string, tmp: string) => void) {
  const { tmp, repo } = sandbox()
  try {
    g(repo, 'init', '-q', '-b', 'main')
    for (const [p, text] of Object.entries(baseFiles)) writeFile(repo, p, text)
    g(repo, 'add', '-A')
    g(repo, 'commit', '-q', '-m', 'base')
    g(repo, 'checkout', '-q', '-b', 'change')
    for (const [p, text] of Object.entries(headFiles)) writeFile(repo, p, text)
    g(repo, 'add', '-A')
    g(repo, 'commit', '-q', '-m', 'change')
    body(repo, tmp)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

function factsOf(repo: string, env = replayEnv()) {
  const got = zhrnCheckRisk(['main', 'change'], repo, env)
  expect(got.stderr).toBe('')
  expect(got.rc).toBe(0)
  return JSON.parse(got.stdout)
}

describe('this repo AGENTS.md as the base policy covers the risk gate, the plan guard, the path parser and poteto', () => {
  const lane = (path: string, policy: string) => raiseLane('normal', [path], reviewGlobs([policy]), exemptGlobs([policy]))
  const GATED = ['cli/src/check/risk.ts', 'cli/src/plan/guard.ts', 'cli/src/paths/index.ts', 'skills/poteto/SKILL.md', 'skills/poteto/playbooks/shipping.md']

  for (const path of GATED) {
    test(`${path}: check risk hits always_review and the guard lane is high-risk`, () => {
      withChange({ 'AGENTS.md': REPO_AGENTS, [path]: 'old\n' }, { [path]: 'new\n' }, (repo) => {
        const facts = factsOf(repo)
        expect(facts.always_review_hits).toEqual([path])
        expect(facts.hits).toEqual(['always_review'])
      })
      expect(lane(path, REPO_AGENTS)).toBe('high-risk')
    }, 20000)
  }

  test('control: neighbours of the gated paths and an exempt path stay clear', () => {
    for (const path of ['cli/src/git/scan.ts', 'cli/src/planner.ts', 'skills/tools/git/SKILL.md', 'cli/package.json']) {
      const [before, after] = path === 'cli/package.json' ? ['{\n  "version": "1.0.0"\n}\n', '{\n  "version": "1.0.1"\n}\n'] : ['old\n', 'new\n']
      withChange({ 'AGENTS.md': REPO_AGENTS, [path]: before }, { [path]: after }, (repo) => expect(factsOf(repo).hits, path).toEqual([]))
      expect(lane(path, REPO_AGENTS), path).toBe('normal')
    }
  }, 20000)

  test('the policy is the base copy: a head that drops it still hits, a head that adds it does not yet', () => {
    const path = 'cli/src/check/risk.ts'
    const bare = '# Agents\n'
    withChange({ 'AGENTS.md': REPO_AGENTS }, { 'AGENTS.md': bare, [path]: 'new\n' }, (repo) =>
      expect(factsOf(repo).always_review_hits).toEqual(['AGENTS.md', path]))
    withChange({ 'AGENTS.md': bare }, { 'AGENTS.md': REPO_AGENTS, [path]: 'new\n' }, (repo) =>
      expect(factsOf(repo).always_review_hits).toEqual(['AGENTS.md']))
  }, 20000)
})

// Audit #4: a Review-exempt package.json is exempt only for a proven version-only bump.
// Inert fixtures: no script here runs and no package here exists.
describe('a Review-exempt package.json is exempt only for a version-only bump', () => {
  const PKG = 'cli/package.json'
  const OLD = '{\n  "name": "inert",\n  "version": "1.2.3",\n  "scripts": {\n    "test": "echo inert"\n  },\n  "devDependencies": {\n    "inert-dep": "^1.0.0"\n  }\n}\n'
  const at = (version: string, text = OLD): string => text.replace('"version": "1.2.3"', `"version": "${version}"`)
  const NEW = at('1.2.4')
  const BASE = { 'AGENTS.md': REPO_AGENTS, [PKG]: OLD }
  const verdict = (repo: string) => {
    const facts = factsOf(repo)
    return { paths: facts.always_review_hits, manifest: facts.manifest_or_lockfile_touched, hits: facts.hits }
  }
  const NEEDS_REVIEW = { paths: [PKG], manifest: true, hits: ['always_review'] }
  const CLEAR = { paths: [], manifest: false, hits: [] }

  const minified = (v: string) => `{"name":"inert","version":"${v}"}\n`
  const EXEMPT: [string, string, string][] = [
    ['a patch bump', OLD, NEW],
    ['a minor bump past 9', at('0.9.9'), at('0.10.0')],
    ['a prerelease becoming its release', at('1.2.3-rc.10'), at('1.2.3')],
    ['a later prerelease with build metadata', at('1.2.3-rc.2'), at('1.2.3-rc.10+b.1')],
    ['tabs and CRLF line ends', OLD.replaceAll('  ', '\t').replaceAll('\n', '\r\n'), NEW.replaceAll('  ', '\t').replaceAll('\n', '\r\n')],
    ['a nested version key that does not change', OLD.replace('"test"', '"version"'), NEW.replace('"test"', '"version"')],
    ['version as the last key, no final newline', '{\n  "name": "inert",\n  "version": "1.0.0"\n}', '{\n  "name": "inert",\n  "version": "1.0.1"\n}'],
  ]
  for (const [name, before, after] of EXEMPT) {
    test(`exempt: ${name}`, () => withChange({ ...BASE, [PKG]: before }, { [PKG]: after }, (repo) => expect(verdict(repo)).toEqual(CLEAR)), 20000)
  }

  const dup = (text: string) => text.replace('  "name"', '  "version": "9.9.9",\n  "name"')
  const bytes = (text: string) => Buffer.from(text.replace('inert-dep', 'inert-\xff'), 'latin1')
  const REVIEW: [string, string | Uint8Array, string | Uint8Array][] = [
    ['a changed script', OLD, OLD.replace('echo inert', 'echo changed')],
    ['an added lifecycle script', OLD, OLD.replace('"test"', '"postinstall": "echo inert",\n    "test"')],
    ['a changed dependency range', OLD, OLD.replace('^1.0.0', '^2.0.0')],
    ['a version bump with a changed script', OLD, NEW.replace('echo inert', 'echo changed')],
    ['a version bump with a changed dependency', OLD, NEW.replace('^1.0.0', '^2.0.0')],
    ['a version bump with a new field', OLD, NEW.replace('"scripts"', '"private": true,\n  "scripts"')],
    ['a version bump with new whitespace', OLD, NEW.replace('"name": ', '"name":  ')],
    ['a version bump that drops the final newline', OLD, NEW.trimEnd()],
    ['a version bump with keys reordered', OLD, NEW.replace('  "version": "1.2.4",\n', '').replace('{\n', '{\n  "version": "1.2.4",\n')],
    ['a script smuggled onto the version line', OLD, at('1.2.4", "x": "y')],
    ['an indent change on the version line', OLD, NEW.replace('  "version"', '    "version"')],
    ['a nested version key only', OLD.replace('"test": "echo inert"', '"version": "1.0.0"'), OLD.replace('"test": "echo inert"', '"version": "1.0.1"')],
    ['a nested version key that equals the top-level one', OLD.replace('"test": "echo inert"', '"version": "1.2.3"'), OLD.replace('"test": "echo inert"', '"version": "1.2.4"')],
    ['a version key inside an array', '[\n{\n"version": "1.0.0"\n}\n]\n', '[\n{\n"version": "1.0.1"\n}\n]\n'],
    ['a downgrade', OLD, at('1.2.2')],
    ['a prerelease downgrade with build metadata that Bun misorders', at('1.2.3-rc'), at('1.2.3-a.2+-')],
    ['build metadata only', at('1.2.3+a'), at('1.2.3+b')],
    ['a version that is not semver', OLD, at('1.3')],
    ['a version with a leading zero', OLD, at('1.02.4')],
    ['a version with shell text', OLD, at('1.2.4$(echo)')],
    ['a version too long to compare', at('99999999999999999999999.0.0'), at('1.0.0')],
    ['an escaped version', OLD, at('1.2.\\u0034')],
    ['a removed version', OLD, OLD.replace('  "version": "1.2.3",\n', '')],
    ['a version that becomes a number', OLD, OLD.replace('"1.2.3"', '2')],
    ['a duplicate top-level version key on both sides', dup(OLD), dup(NEW)],
    ['a duplicate version key spelled with an escape', dup(OLD).replace('"version": "9', '"\\u0076ersion": "9'), dup(NEW).replace('"version": "9', '"\\u0076ersion": "9')],
    ['a duplicate scripts key on both sides', OLD.replace('"name"', '"scripts": {},\n  "name"'), NEW.replace('"name"', '"scripts": {},\n  "name"')],
    ['invalid JSON on the head', OLD, NEW.replace('"scripts": {', '"scripts": ')],
    ['invalid JSON on both sides', OLD.slice(0, -2), NEW.slice(0, -2)],
    ['a comment on both sides', `// note\n${OLD}`, `// note\n${NEW}`],
    ['a byte order mark on both sides', `\ufeff${OLD}`, `\ufeff${NEW}`],
    ['invalid UTF-8 on both sides', bytes(OLD), bytes(NEW)],
    ['an empty head', OLD, ''],
    ['a one-line file, where the line holds more than the version', minified('1.0.0'), minified('1.0.1')],
  ]
  for (const [name, before, after] of REVIEW) {
    test(`review: ${name}`, () => withChange({ ...BASE, [PKG]: before }, { [PKG]: after }, (repo) => expect(verdict(repo)).toEqual(NEEDS_REVIEW)), 20000)
  }

  /** The head commit, amended by `edit`. */
  const amend = (repo: string, edit: () => void) => {
    edit()
    g(repo, 'add', '-A')
    g(repo, 'commit', '-q', '--amend', '-m', 'change')
  }

  test('review: an added, a deleted and a renamed package.json', () => {
    withChange({ 'AGENTS.md': REPO_AGENTS }, { [PKG]: NEW }, (repo) => expect(verdict(repo)).toEqual(NEEDS_REVIEW))
    withChange(BASE, { 'other.txt': 'x\n' }, (repo) => {
      amend(repo, () => rmSync(join(repo, PKG)))
      expect(verdict(repo)).toEqual(NEEDS_REVIEW)
    })
    const exempt = '- Review-exempt paths: a/package.json, b/package.json\n'
    withChange({ 'AGENTS.md': exempt, 'a/package.json': OLD }, { 'b/package.json': NEW }, (repo) => {
      amend(repo, () => rmSync(join(repo, 'a/package.json')))
      expect(factsOf(repo).hits).toEqual(['always_review'])
    })
  }, 20000)

  test('review: a mode change, with and without a bump, and a symlink', () => {
    for (const text of [OLD, NEW]) {
      withChange(BASE, { [PKG]: text, 'other.txt': 'x\n' }, (repo) => {
        amend(repo, () => chmodSync(join(repo, PKG), 0o755))
        expect(verdict(repo)).toEqual(NEEDS_REVIEW)
      })
    }
    withChange(BASE, { [PKG]: NEW }, (repo) => {
      amend(repo, () => {
        rmSync(join(repo, PKG))
        symlinkSync('other.json', join(repo, PKG))
      })
      expect(verdict(repo)).toEqual(NEEDS_REVIEW)
    })
  }, 20000)

  test('the two sides are the merge base and the head commit, as in the diff', () => {
    const onMain = (repo: string, text: string) => {
      g(repo, 'checkout', '-q', 'main')
      writeFile(repo, PKG, text)
      g(repo, 'commit', '-qam', 'main moves')
      g(repo, 'checkout', '-q', 'change')
    }
    // Against the moved base tip this is a downgrade with a script change.
    withChange(BASE, { [PKG]: NEW }, (repo) => {
      onMain(repo, at('2.0.0').replace('echo inert', 'echo main'))
      expect(verdict(repo)).toEqual(CLEAR)
    })
    // Against the moved base tip this is a version-only bump.
    const script = (text: string) => text.replace('echo inert', 'echo changed')
    withChange(BASE, { [PKG]: script(NEW) }, (repo) => {
      onMain(repo, script(OLD))
      expect(verdict(repo)).toEqual(NEEDS_REVIEW)
    })
  }, 20000)

  test('uncommitted text, staged or not, changes nothing', () => {
    const script = NEW.replace('echo inert', 'echo changed')
    for (const [committed, dirty, want] of [[script, NEW, NEEDS_REVIEW], [NEW, script, CLEAR]] as const) {
      withChange(BASE, { [PKG]: committed }, (repo) => {
        writeFile(repo, PKG, dirty)
        expect(verdict(repo)).toEqual(want)
        g(repo, 'add', '-A')
        expect(verdict(repo)).toEqual(want)
      })
    }
  }, 20000)

  test('a change cannot exempt itself: the policy is the base copy', () => {
    const none = REPO_AGENTS.replace(/^- Review-exempt paths:.*\n/m, '')
    expect(none).not.toBe(REPO_AGENTS)
    withChange({ ...BASE, 'AGENTS.md': none }, { 'AGENTS.md': REPO_AGENTS, [PKG]: NEW }, (repo) =>
      expect(factsOf(repo).always_review_hits).toEqual(['AGENTS.md', PKG]))
    withChange({ ...BASE, 'AGENTS.md': none }, { [PKG]: NEW }, (repo) => expect(verdict(repo)).toEqual(NEEDS_REVIEW))
  }, 20000)

  test('a -diff attribute or a textconv driver does not hide a changed script', () => {
    const script = NEW.replace('echo inert', 'echo changed')
    withChange(BASE, { [PKG]: script, 'cli/.gitattributes': '* -diff\n' }, (repo) => expect(verdict(repo)).toEqual(NEEDS_REVIEW))
    withChange({ ...BASE, '.gitattributes': '*.json diff=gone\n' }, { [PKG]: script }, (repo) => {
      g(repo, 'config', 'diff.gone.textconv', 'true')
      expect(verdict(repo)).toEqual(NEEDS_REVIEW)
    })
  }, 20000)

  for (const command of ['--raw', 'cat-file']) {
    test(`a failing git ${command} exits 2 with no facts`, () => {
      withChange(BASE, { [PKG]: NEW }, (repo, tmp) => {
        const real = Bun.which('git') as string
        writeFile(tmp, 'bin/git', `#!/bin/sh\nfor a in "$@"; do [ "$a" = "${command}" ] && { "${real}" "$@"; echo "fatal: shim" >&2; exit 128; }; done\nexec "${real}" "$@"\n`)
        chmodSync(join(tmp, 'bin/git'), 0o755)
        const got = zhrnCheckRisk(['main', 'change'], repo, replayEnv({ PATH: `${join(tmp, 'bin')}:${process.env.PATH}` }))
        expect(got.rc).toBe(2)
        expect(got.stdout).toBe('')
        expect(got.stderr).toMatch(/^zstack-cli check risk: git .* failed: fatal: shim\n$/)
      })
    }, 20000)
  }

  test('two exempt package.json files are judged apart, and an unlisted one still hits', () => {
    const policy = '- Review-exempt paths: a/package.json, b/package.json\n'
    const before = { 'AGENTS.md': policy, 'a/package.json': OLD, 'b/package.json': OLD, 'c/package.json': OLD }
    const facts = (head: Record<string, string>) => {
      let hit: unknown
      withChange(before, head, (repo) => { hit = factsOf(repo).manifest_or_lockfile_touched })
      return hit
    }
    expect(facts({ 'a/package.json': NEW, 'b/package.json': NEW })).toBe(false)
    expect(facts({ 'a/package.json': NEW, 'b/package.json': OLD.replace('^1.0.0', '^2.0.0') })).toBe(true)
    expect(facts({ 'c/package.json': NEW })).toBe(true)
  }, 20000)

  test('control: the lockfile, the Dependabot config and other exempt manifests stay exempt by path', () => {
    withChange({ ...BASE, 'cli/bun.lock': 'a\n', '.github/dependabot.yml': 'version: 2\n' }, { 'cli/bun.lock': 'b\n', '.github/dependabot.yml': 'version: 2\nupdates: []\n', [PKG]: NEW }, (repo) => expect(verdict(repo)).toEqual(CLEAR))
    withChange({ 'AGENTS.md': '- Review-exempt paths: Cargo.toml\n', 'Cargo.toml': 'a\n' }, { 'Cargo.toml': 'b\n' }, (repo) => expect(verdict(repo)).toEqual(CLEAR))
  }, 20000)
})

describe('zstack-cli check risk fails closed when a git diff fails', () => {
  const change = (body: (repo: string, tmp: string) => void) => withChange({ 'AGENTS.md': '# Agents\n' }, { 'src/a.ts': lines(3000) }, body)

  test('a broken diff.orderFile exits 2 with no facts; a valid one prints them', () => {
    change((repo, tmp) => {
      g(repo, 'config', 'diff.orderFile', join(tmp, 'missing'))
      const got = zhrnCheckRisk(['main', 'change'], repo, replayEnv())
      expect(got.rc).toBe(2)
      expect(got.stdout).toBe('')
      expect(got.stderr).toContain('zstack-cli check risk: git diff --numstat failed: fatal:')
      writeFile(tmp, 'order', '*.ts\n')
      g(repo, 'config', 'diff.orderFile', join(tmp, 'order'))
      expect(factsOf(repo).hits).toEqual(['size'])
    })
  }, 20000)

  // orderFile breaks the first diff only; the shim fails one diff at a time, after partial output.
  for (const [name, flag] of [['numstat', '--numstat'], ['deleted files', '--name-status'], ['per-file patch', '-U0']] as const) {
    test(`a failure of the ${name} diff alone exits 2 with no facts`, () => {
      change((repo, tmp) => {
        const real = Bun.which('git') as string
        const shim = (fail: string) => {
          writeFile(tmp, 'bin/git', `#!/bin/sh\nfor a in "$@"; do [ "$a" = "${fail}" ] && { "${real}" "$@"; echo "fatal: shim" >&2; exit 128; }; done\nexec "${real}" "$@"\n`)
          spawnSync('chmod', ['+x', join(tmp, 'bin/git')])
        }
        const env = replayEnv({ PATH: `${join(tmp, 'bin')}:${process.env.PATH}` })
        shim('--no-such-flag')
        expect(factsOf(repo, env).hits).toEqual(['size'])
        shim(flag)
        const got = zhrnCheckRisk(['main', 'change'], repo, env)
        expect(got.rc).toBe(2)
        expect(got.stdout).toBe('')
        expect(got.stderr).toBe(`zstack-cli check risk: git diff ${flag} failed: fatal: shim\n`)
      })
    }, 20000)
  }
})

describe('zstack-cli check risk ignores .gitattributes when it decides what is binary', () => {
  const BASE = { 'AGENTS.md': '# Agents\n', 'src/big.ts': 'old\n' }

  for (const [name, path, attr] of [
    ['-diff', '.gitattributes', '*.ts -diff\n'],
    ['the binary macro', '.gitattributes', '*.ts binary\n'],
    ['a nested file', 'src/.gitattributes', '* -diff\n'],
  ] as const) {
    test(`${name} in the change does not hide a 3000-line change from size`, () => {
      withChange(BASE, { [path]: attr, 'src/big.ts': lines(3000) }, (repo) => {
        const facts = factsOf(repo)
        expect(facts.counted_lines).toBe(3002) // 3000 added, 1 deleted, 1 attribute line
        expect(facts.hits).toEqual(['size'])
      })
    }, 20000)
  }

  test('-diff already on the base does not hide it either', () => {
    withChange({ ...BASE, '.gitattributes': '*.ts -diff\n' }, { 'src/big.ts': lines(3000) }, (repo) => expect(factsOf(repo).counted_lines).toBe(3001))
  }, 20000)

  test('-diff in the user attributes file does not hide it either', () => {
    withChange(BASE, { 'src/big.ts': lines(3000) }, (repo, tmp) => {
      writeFile(tmp, 'attrs', '*.ts -diff\n')
      g(repo, 'config', 'core.attributesFile', join(tmp, 'attrs'))
      expect(factsOf(repo).counted_lines).toBe(3001)
    })
  }, 20000)

  test('-diff does not hide a skip marker or a removed assertion', () => {
    const skip = `test${'.skip'}('a', () => {})\n`
    withChange({ ...BASE, 'tests/a.test.ts': `${'expect'}(1).toBe(1)\n` }, { '.gitattributes': '*.ts -diff\n', 'tests/a.test.ts': skip }, (repo) => {
      const facts = factsOf(repo)
      expect(facts.test_changes.skip_markers_added).toEqual([`tests/a.test.ts:1: ${skip.trimEnd()}`])
      expect(facts.test_changes.assertions_removed).toEqual(['tests/a.test.ts: -1'])
      expect(facts.hits).toEqual(['tests'])
    })
  }, 20000)

  for (const [where, head] of [['', {}], [', even when the change unsets it', { '.gitattributes': '*.ts -diff\n' }]] as const) {
    test(`a diff attribute on the base still makes a NUL file count and its markers show${where}`, () => {
      const skip = `it${'.skip'}('a', () => {})\n`
      withChange({ ...BASE, '.gitattributes': '*.ts diff\n' }, { ...head, 'src/big.ts': `// \0\n${skip}${lines(2998)}` }, (repo) => {
        const facts = factsOf(repo)
        expect(facts.counted_lines).toBe('.gitattributes' in head ? 3003 : 3001)
        expect(facts.test_changes.skip_markers_added).toEqual([`src/big.ts:2: ${skip.trimEnd()}`])
        expect(facts.hits).toEqual(['size', 'tests'])
      })
    }, 20000)
  }

  test('a textconv driver on the base still shows the markers of a NUL file, which counts 0', () => {
    const skip = `it${'.skip'}('a', () => {})`
    const before = { ...BASE, '.gitattributes': '*.ts diff=nul\n', 'tests/a.test.ts': '// \0\nexpect(1).toBe(1)\n' }
    withChange(before, { 'tests/a.test.ts': `// \0\n${skip}\n` }, (repo) => {
      g(repo, 'config', 'diff.nul.textconv', "tr -d '\\000' <")
      const facts = factsOf(repo)
      expect(facts.counted_lines + facts.excluded_lines).toBe(0)
      expect(facts.test_changes.skip_markers_added).toEqual([`tests/a.test.ts:2: ${skip}`])
      expect(facts.test_changes.assertions_removed).toEqual(['tests/a.test.ts: -1'])
      expect(facts.hits).toEqual(['tests'])
    })
  }, 20000)

  // rot13 stands for an encoded text file: its raw lines count, only the textconv shows the marker.
  for (const binary of [false, true]) {
    test(`a textconv driver on the base still shows the markers of an encoded text file${binary ? ', binary=true' : ''}`, () => {
      const rot13 = (s: string) => s.replace(/[a-z]/gi, (c) => String.fromCharCode(c.charCodeAt(0) + (c.toLowerCase() < 'n' ? 13 : -13)))
      const skip = `it${'.skip'}('a', () => {})`
      const before = { ...BASE, '.gitattributes': '*.enc diff=rot\n', 'tests/a.test.ts.enc': rot13('expect(1).toBe(1)\n') }
      withChange(before, { 'tests/a.test.ts.enc': rot13(`${skip}\n`) }, (repo) => {
        g(repo, 'config', 'diff.rot.textconv', 'tr A-Za-z N-ZA-Mn-za-m <')
        if (binary) g(repo, 'config', 'diff.rot.binary', 'true')
        const facts = factsOf(repo)
        expect(facts.counted_lines + facts.excluded_lines).toBe(2)
        expect(facts.test_changes.skip_markers_added).toEqual([`tests/a.test.ts.enc:1: ${skip}`])
        expect(facts.test_changes.assertions_removed).toEqual(['tests/a.test.ts.enc: -1'])
        expect(facts.hits).toEqual(['tests'])
      })
    }, 20000)
  }

  test('a test file the base marks -diff, renamed with new line ends, is still listed as removed', () => {
    const before = { ...BASE, '.gitattributes': '*.ts -diff\n', 'tests/a.test.ts': lines(50) }
    withChange(before, { 'tests/b.test.ts': lines(50).replaceAll('\n', '\r\n') }, (repo) => {
      g(repo, 'rm', '-q', 'tests/a.test.ts')
      g(repo, 'commit', '-q', '-m', 'rename')
      const facts = factsOf(repo)
      expect(facts.test_changes.removed_files).toEqual(['tests/a.test.ts'])
      expect(facts.hits).toEqual(['tests'])
    })
  }, 20000)

  // With a gitlink in the diff git loads the index, and may then read a clean checked-out file
  // instead of its blob. Such a file differs from the blob when an attribute converts it.
  const checkedOutWithGitlink = (repo: string, attributes?: string) => {
    if (attributes) writeFile(repo, '.gitattributes', attributes)
    if (attributes) g(repo, 'add', '.gitattributes')
    g(repo, 'update-index', '--add', '--cacheinfo', `160000,${'1'.repeat(40)},sub`)
    mkdirSync(join(repo, 'sub'))
    g(repo, 'commit', '-q', '-m', 'gitlink')
    rmSync(join(repo, 'src/big.ts'))
    g(repo, 'checkout', '-q', '--', 'src/big.ts')
    utimesSync(join(repo, 'src/big.ts'), 1e9, 1e9) // older than the index, so git trusts the file
    g(repo, 'status')
  }

  test('a working-tree-encoding in the change does not hide a 3000-line change from size', () => {
    withChange(BASE, { 'src/big.ts': lines(3000) }, (repo) => {
      checkedOutWithGitlink(repo, '*.ts working-tree-encoding=UTF-16LE\n')
      const facts = factsOf(repo)
      expect(facts.counted_lines).toBe(3003) // as without the attribute: 3001 in big.ts, 1 each for .gitattributes and sub
      expect(facts.hits).toEqual(['size'])
    })
  }, 20000)

  test('control: eol=crlf on the base does not turn a one-line change into a size hit', () => {
    const before = { ...BASE, '.gitattributes': '*.ts text eol=crlf\n', 'src/big.ts': lines(1000) }
    withChange(before, { 'src/big.ts': lines(1000) + 'one more\n' }, (repo) => {
      checkedOutWithGitlink(repo)
      const facts = factsOf(repo)
      expect(facts.counted_lines).toBe(2)
      expect(facts.hits).toEqual([])
    })
  }, 20000)

  test('two removed test files whose names decode to the same string are both listed', () => {
    withChange(BASE, { 'src/a.ts': 'a\n' }, (repo) => {
      const blob = spawnSync('git', ['-C', repo, 'rev-parse', 'main:AGENTS.md'], { env: replayEnv(), encoding: 'utf8' }).stdout.trim()
      const entry = (name: number) => Buffer.concat([Buffer.from(`100644 ${blob}\ttests/`), Buffer.from([name]), Buffer.from('.test.ts\0')])
      const input = Buffer.concat([entry(0xfe), entry(0xff)])
      expect(spawnSync('git', ['-C', repo, 'update-index', '--add', '-z', '--index-info'], { env: replayEnv(), input }).status).toBe(0)
      g(repo, 'commit', '-q', '-m', 'names')
      g(repo, 'branch', '-f', 'main')
      g(repo, 'read-tree', 'HEAD~1')
      g(repo, 'commit', '-q', '-m', 'remove')
      expect(factsOf(repo).test_changes.removed_files).toEqual(['tests/\ufffd.test.ts', 'tests/\ufffd.test.ts'])
    })
  }, 20000)

  test('two file names that decode to the same string both count', () => {
    withChange({ ...BASE, 'src/blob.ts': lines(3000) }, { 'src/big.ts': 'new\n' }, (repo) => {
      // Invalid UTF-8 names go through the index: macOS file systems refuse them.
      const index = (path: string, name: number) => {
        const blob = spawnSync('git', ['-C', repo, 'rev-parse', `change:${path}`], { env: replayEnv(), encoding: 'utf8' }).stdout.trim()
        return Buffer.concat([Buffer.from(`100644 ${blob}\tsrc/`), Buffer.from([name]), Buffer.from('.ts\0')])
      }
      const input = Buffer.concat([index('src/blob.ts', 0xfe), index('src/big.ts', 0xff)])
      expect(spawnSync('git', ['-C', repo, 'update-index', '--add', '-z', '--index-info'], { env: replayEnv(), input }).status).toBe(0)
      g(repo, 'commit', '-q', '-m', 'names')
      const facts = factsOf(repo)
      expect(facts.counted_lines).toBe(3003) // 3000 and 1 under the two names, 2 in src/big.ts
      expect(facts.hits).toEqual(['size'])
    })
  }, 20000)

  test('control: NUL content still counts 0, linguist-generated on the base still excludes', () => {
    withChange(
      { ...BASE, '.gitattributes': 'gen/** linguist-generated\n' },
      { 'img.png': `\0${lines(3000)}`, 'gen/api.ts': lines(3000), 'src/big.ts': 'new\n' },
      (repo) => {
        const facts = factsOf(repo)
        expect(facts.counted_lines).toBe(2)
        expect(facts.excluded_lines).toBe(3000)
        expect(facts.excluded_paths).toEqual(['gen/api.ts'])
        expect(facts.hits).toEqual([])
      },
    )
  }, 20000)
})

describe('zstack-cli check dispatch stays out of the plan path (R9)', () => {
  const src = join(CLI_ROOT, 'src')
  test('cli.ts loads commands.ts only after it has sent `plan` elsewhere', () => {
    const cli = readFileSync(join(src, 'cli.ts'), 'utf8')
    expect(cli).not.toMatch(/^import /m)
    const [plan, rest] = cli.split('} else {') as [string, string]
    expect(plan.match(/import\('.*?'\)/g)).toEqual(["import('./plan/index')"])
    expect(rest).toContain("import('./commands')")
  })

  test('nothing under src/plan or src/paths imports from src/check', () => {
    const offenders: string[] = []
    for (const dir of ['plan', 'paths']) {
      for (const f of readdirSync(join(src, dir), { recursive: true }) as string[]) {
        if (!f.endsWith('.ts')) continue
        if (/from ['"][^'"]*check\//.test(readFileSync(join(src, dir, f), 'utf8'))) offenders.push(`${dir}/${f}`)
      }
    }
    expect(offenders).toEqual([])
  })
})

describe('glob refusal and the proof policy path', () => {
  test('a glob the matcher refuses exits 2, the documented usage/config exit (glob-exit-3)', () => {
    withChange({ 'AGENTS.md': '- Always-review paths: [[=a=]]\n', f: 'a\n' }, { f: 'b\n' }, (repo) => {
      const got = zhrnCheckRisk(['main', 'change'], repo, replayEnv())
      expect(got.rc).toBe(2)
      expect(got.stdout).toBe('')
      expect(got.stderr).toContain('zstack-cli check risk:')
    })
  }, 20000)

  test('a refused glob exits 2 also when an earlier glob matches every changed path', () => {
    for (const agents of ['- Always-review paths: src/**, lib/@(a|b)\n', '- Review-exempt paths: src/**, lib/@(a|b)\n']) {
      withChange({ 'AGENTS.md': agents, 'src/f.ts': 'a\n' }, { 'src/f.ts': 'b\n' }, (repo) => {
        const got = zhrnCheckRisk(['main', 'change'], repo, replayEnv())
        expect(got.rc).toBe(2)
        expect(got.stdout).toBe('')
        expect(got.stderr).toContain('glob "lib/@(a|b)": uses the extended glob "@("')
      })
    }
  }, 20000)

  test('.monows/proof-policy.json is always-review, even under a bare AGENTS.md or an exempt glob', () => {
    for (const agents of ['# Agents\n', '- Review-exempt paths: .monows/**\n']) {
      withChange({ 'AGENTS.md': agents, '.monows/proof-policy.json': '{}\n' }, { '.monows/proof-policy.json': '{"a":1}\n' }, (repo) => {
        const facts = factsOf(repo)
        expect(facts.always_review_hits).toEqual(['.monows/proof-policy.json'])
        expect(facts.hits).toContain('always_review')
      })
    }
  }, 20000)
})
