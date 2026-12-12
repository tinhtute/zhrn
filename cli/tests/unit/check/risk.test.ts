import { describe, expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { CLI_ROOT, FIXTURES, dropHits, replayEnv, zhrnCheckRisk } from './replay'

// Golden parity for `zhrn check risk` against the retired risk-facts script's recipe cases
// (cli/tests/fixtures/check/risk-facts-cases). The 30 real-history cases need full
// history and replay through tests/replay/risk-history.ts instead.
// Named differences, and the only ones allowed:
//   1. the `"hits": [...]` line, new in zhrn (R3), is dropped before comparing stdout;
//   2. case `help` prints zhrn's own help, so it asserts rc 0 and the zhrn usage line;
//   3. stderr carries the prefix `zhrn check risk` where the script said its own name.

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

const CASES_DIR = join(FIXTURES, 'risk-facts-cases')
const cases = readdirSync(CASES_DIR)
  .filter((f) => f.endsWith('.json'))
  .sort()
  .map((f) => JSON.parse(readFileSync(join(CASES_DIR, f), 'utf8')) as RecipeCase)

function sandbox(): { tmp: string; repo: string } {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'zhrn-risk-')))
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

describe('zhrn check risk: risk-facts golden parity', () => {
  test('the recipe goldens are present', () => {
    expect(cases.length).toBe(29)
  })

  for (const c of cases) {
    if (c.name === 'risk-facts-cases/help') continue
    test(c.name, () => {
      const got = replay(c)
      expect(dropHits(got.stdout)).toBe(c.stdout)
      expect(got.rc).toBe(c.rc)
      expect(got.stderr).toBe(c.stderr.replace(/^risk-facts[.]sh:/, 'zhrn check risk:').replace(/usage: risk-facts[.]sh <base> <sha>/, 'usage: zhrn check risk <base> <head>'))
    }, 20000)
  }

  test('help (named exception): zhrn help, rc 0', () => {
    const c = cases.find((x) => x.name === 'risk-facts-cases/help') as RecipeCase
    expect(c.rc).toBe(0)
    for (const flag of ['--help', '-h']) {
      const got = replay({ ...c, argv: [flag] })
      expect(got.rc).toBe(0)
      expect(got.stdout).toContain('Usage: zhrn check risk <base> <head>')
    }
  })
})

function g(repo: string, ...args: string[]) {
  const r = spawnSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { env: replayEnv(), encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`)
}

function writeFile(repo: string, path: string, text: string) {
  mkdirSync(dirname(join(repo, path)), { recursive: true })
  writeFileSync(join(repo, path), text)
}

describe('zhrn check risk: hits and the R1 Always-review line', () => {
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

describe('zhrn check dispatch stays out of the plan path (R9)', () => {
  const src = join(CLI_ROOT, 'src')
  test('cli.ts imports ./check/index only in the argv[2] === "check" branch', () => {
    const cli = readFileSync(join(src, 'cli.ts'), 'utf8')
    expect(cli.match(/import\('\.\/check\/index'\)/g)?.length).toBe(1)
    expect(cli).toMatch(/process\.argv\[2\] === 'check'\) \{\n {2}quietOnClosedStdout\(\)\n {2}import\('\.\/check\/index'\)/)
    expect(cli).not.toMatch(/^import .*check/m)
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
