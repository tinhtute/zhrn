// COVERED: a range that touches a domain of .monows/proof-policy.json passes that domain's checks, with or without a plan.

import { afterAll, afterEach, describe, expect, setSystemTime, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defaultGuardDeps, runGuard, type ProofResult } from '../../../src/plan/guard'
import { proofSetHash } from '../../../src/plan/block'
import { POLICY_FILE, type PolicyDomain } from '../../../src/plan/policy'

const PASS = 'zstack-cli check formal --expect pass -- test -f core.sh'
const VIOLATION = 'zstack-cli check formal --expect violation --violation-exit 1 -- false'
const CORE: PolicyDomain = { name: 'core', globs: ['src/**'], class: 'property', checks: [PASS, VIOLATION] }
const PLAN = '.monows/plans/active/demo.md'
const OK: ProofResult = { code: 0, output: '' }

const dirs: string[] = []
afterAll(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })))
afterEach(() => void setSystemTime())

const policy = (...domains: PolicyDomain[]): string => JSON.stringify({ version: 2, domains })
const ownerLine = (text: string): string => '- 2026-12-26T00:00:00Z — build — decision — owner 2026-12-26: ' + text + '\n'

/** A repository whose first commit holds `base` as its policy, and src/a.ts and src/b.ts. */
function repo(base: string | null = policy(CORE)) {
  const dir = mkdtempSync(join(tmpdir(), 'zstack-cli-covered-'))
  dirs.push(dir)
  const env = { PATH: process.env['PATH'], HOME: dir, GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com' }
  const git = (...args: string[]): string => {
    const r = Bun.spawnSync(['git', ...args], { cwd: dir, env, stderr: 'pipe' })
    if (r.exitCode !== 0) throw new Error('git ' + args.join(' ') + ': ' + r.stderr.toString())
    return r.stdout.toString().trim()
  }
  const write = (path: string, text: string): void => {
    mkdirSync(join(dir, path, '..'), { recursive: true })
    writeFileSync(join(dir, path), text)
  }
  /** Commits these files; null deletes one. Returns the commit. */
  const commit = (files: Record<string, string | null>): string => {
    for (const [path, text] of Object.entries(files)) {
      if (text === null) git('rm', '-q', path)
      else write(path, text)
    }
    git('add', '-A')
    git('commit', '-q', '-m', 'chore: x')
    return git('rev-parse', 'HEAD')
  }
  git('init', '-q', '-b', 'master')
  const start = commit({ 'src/a.ts': '1\n', 'src/b.ts': '1\n', 'docs/x.md': '1\n', ...(base === null ? {} : { [POLICY_FILE]: base }) })
  git('update-ref', 'refs/remotes/origin/master', 'HEAD')
  const plan = (lines: string[], log = ''): string =>
    ['---', 'zhrn-plan: 1', 'lane: high-risk', 'base: ' + start + ' rc=0', 'phase: build', ...lines, '---', '# demo', '', '## Log', log].join('\n')
  /** Runs the guard; each command gets the result `answer` gives it. */
  const guard = async (args: string[], answer: (command: string) => ProofResult = () => OK, sub = '.') => {
    const ran: string[] = []
    let out = ''
    let err = ''
    const ctx = { cwd: join(dir, sub), env, stdout: (t: string) => { out += t }, stderr: (t: string) => { err += t } }
    const code = await runGuard(args, ctx, { ...defaultGuardDeps(ctx), runProof: (c) => (ran.push(c), answer(c)) })
    return { code, out, err, ran }
  }
  return { dir, git, write, commit, start, plan, guard, range: start + '..HEAD' }
}

describe('R1: a covered change runs the checks of its domain', () => {
  test('without a plan: each check once, its exit code, seconds and commit are printed', async () => {
    const r = repo()
    const head = r.commit({ 'src/a.ts': '2\n' })
    const got = await r.guard(['--range', r.range])
    expect(got).toMatchObject({ code: 0, err: '', ran: [PASS, VIOLATION] })
    expect(got.out).toMatch(new RegExp('^covered: core: exit 0 in \\d+\\.\\d s at ' + head.slice(0, 12) + ': ' + PASS + '$', 'm'))
  })

  test('without a plan: a failing check refuses with its output, and the others still run', async () => {
    const r = repo()
    r.commit({ 'src/a.ts': '2\n' })
    const got = await r.guard(['--range', r.range], (c) => (c === PASS ? { code: 1, output: '[violation] the file is lost\n' } : OK))
    expect(got).toMatchObject({ code: 1, ran: [PASS, VIOLATION] })
    expect(got.err).toStartWith('refused: covered core: COVERED: check exited 1: ' + PASS + ' ([violation] the file is lost); next: ')
  })

  test('a deleted file and a file renamed out of the domain count; a change outside it runs nothing', async () => {
    for (const change of [{ 'src/a.ts': null }, { 'src/a.ts': null, 'lib/a.ts': '1\n' }]) {
      const r = repo()
      r.commit(change)
      expect((await r.guard(['--range', r.range])).ran).toEqual([PASS, VIOLATION])
    }
    const r = repo()
    r.commit({ 'docs/x.md': '2\n' })
    expect(await r.guard(['--range', r.range])).toMatchObject({ code: 0, out: '', ran: [] })
    expect(await r.guard(['--range', r.start + '..' + r.start])).toMatchObject({ code: 0, ran: [] })
  })

  test('a repository without a policy runs nothing; one whose policy does not parse is refused', async () => {
    const none = repo(null)
    none.commit({ 'src/a.ts': '2\n' })
    expect(await none.guard(['--range', none.range])).toMatchObject({ code: 0, err: '', ran: [] })
    const broken = repo('{')
    broken.commit({ 'src/a.ts': '2\n' })
    const got = await broken.guard(['--range', broken.range])
    expect(got).toMatchObject({ code: 1, ran: [] })
    expect(got.err).toContain('COVERED: it does not parse')
    // the commit that repairs it passes its checks
    broken.commit({ [POLICY_FILE]: policy(CORE) })
    expect(await broken.guard(['--range', broken.range])).toMatchObject({ code: 0, ran: [PASS, VIOLATION] })
  })

  test('two domains with one command, and a plan proof that is the same command, run it once', async () => {
    const twin: PolicyDomain = { ...CORE, name: 'twin' }
    const r = repo(policy(CORE, twin))
    const classes = 'output,unit,integration,property'
    const p = 'p: build 1 ' + classes + '\t' + PASS
    r.commit({ [PLAN]: r.plan([p]) })
    const judged = r.commit({ 'src/a.ts': '2\n' })
    const hash = proofSetHash({ classes: ['output', 'unit', 'integration', 'property'], proofs: [PASS] })
    r.commit({ [PLAN]: r.plan([p, 'v: build 1 APPROVED full independent opus ' + judged + ' ' + hash]) })
    const got = await r.guard(['--range', r.range])
    expect(got.err).toBe('')
    expect(got).toMatchObject({ code: 0, ran: [PASS, VIOLATION] })
    expect(got.out).toContain('re-executing proof [v build 1]: ' + PASS)
  })

  test('--staged runs nothing and names the domain and each command; --no-proofs says CI runs them', async () => {
    const r = repo()
    r.write('src/a.ts', '2\n')
    r.git('add', '-A')
    const staged = await r.guard(['--staged'])
    expect(staged).toMatchObject({ code: 0, err: '', ran: [] })
    expect(staged.out).toBe([PASS, VIOLATION].map((c) => 'covered: core: not run at commit time, zstack-cli plan guard --range in CI runs it: ' + c + '\n').join(''))
    r.git('commit', '-q', '-m', 'chore: a')
    const skipped = await r.guard(['--range', r.range, '--no-proofs'])
    expect(skipped).toMatchObject({ code: 0, err: '', ran: [] })
    expect(skipped.out).toContain('covered: core: not rerun (--no-proofs), zstack-cli plan guard --range in CI runs it: ' + PASS)
  })

  test('refused when the checked-out tree is not the range: another commit, or an uncommitted change to covered code', async () => {
    const r = repo()
    const head = r.commit({ 'src/a.ts': '2\n' })
    r.write('docs/x.md', 'not covered\n')
    expect((await r.guard(['--range', r.range])).code).toBe(0)
    r.write('src/new.ts', 'x\n')
    const dirty = await r.guard(['--range', r.range])
    expect(dirty).toMatchObject({ code: 1, ran: [] })
    expect(dirty.err).toContain('src/new.ts has an uncommitted change')
    r.git('stash', '-q', '-u')
    r.git('checkout', '-q', r.start)
    const elsewhere = await r.guard(['--range', r.start + '..' + head])
    expect(elsewhere).toMatchObject({ code: 1, ran: [] })
    expect(elsewhere.err).toContain('does not hold ' + head)
    // CI checks out the merge of the pull request: the head is in it
    r.git('merge', '-q', '--no-ff', '-m', 'merge', head)
    expect((await r.guard(['--range', r.start + '..' + head])).code).toBe(0)
  })

  test('the line names the commit that ran: HEAD, where that is not the range head', async () => {
    const r = repo()
    const broken = r.commit({ 'src/a.ts': '2\n' })
    const head = r.commit({ 'src/a.ts': '3\n' })
    const got = await r.guard(['--range', r.start + '..' + broken])
    expect(got.out).toContain(' s at ' + head.slice(0, 12) + ' (holds ' + broken.slice(0, 12) + '): ' + PASS)
  })

  test('a submodule at the root of a glob is covered', async () => {
    const r = repo(policy({ ...CORE, globs: ['vendor/lib/**'] }))
    mkdirSync(join(r.dir, 'vendor/lib'), { recursive: true })
    r.git('update-index', '--add', '--cacheinfo', '160000,' + r.start + ',vendor/lib')
    r.git('commit', '-q', '-m', 'chore: submodule')
    expect((await r.guard(['--range', r.range])).ran).toEqual([PASS, VIOLATION])
  })

  test('a file a glob leaves out runs no check', async () => {
    const r = repo(policy({ ...CORE, globs: ['src/!(*.md)'] }))
    r.commit({ 'src/readme.md': '1\n' })
    expect((await r.guard(['--range', r.range])).ran).toEqual([])
  })

  test('diff.relative in the git config hides no path from a subdirectory', async () => {
    const r = repo()
    r.commit({ 'src/a.ts': '2\n' })
    r.git('config', 'diff.relative', 'true')
    expect((await r.guard(['--range', r.range], undefined, 'docs')).ran).toEqual([PASS, VIOLATION])
  })
})

describe('R4: coverage changes with its own checks, and shrinks only with the owner', () => {
  const change = async (next: PolicyDomain[], owner?: string) => {
    const r = repo()
    r.commit({ 'src/a.ts': '2\n', [POLICY_FILE]: policy(...next), ...(owner === undefined ? {} : { [PLAN]: r.plan(['p: build 1 output,unit,integration\ttest -f a'], ownerLine(owner)) }) })
    return r.guard(['--range', r.range])
  }

  test('a glob, a check or the domain taken out in the same diff is refused', async () => {
    const other = 'zstack-cli check formal --expect pass -- true'
    for (const [next, part] of [
      [[{ ...CORE, globs: ['lib/**'] }], 'core glob src/**'],
      [[{ ...CORE, checks: [other, VIOLATION] }], 'core check 1'],
      [[], 'core'],
    ] as [PolicyDomain[], string][]) {
      const got = await change(next)
      expect(got.code, part).toBe(1)
      expect(got.err).toContain('POLICY WEAKEN: removes ' + part)
    }
    // the narrowed domain still runs, since the base's glob matches the change
    expect((await change([{ ...CORE, globs: ['lib/**'] }])).ran).toEqual([PASS, VIOLATION])
  })

  test("the owner's line lets it through; the head's commands run, and a removed domain runs none", async () => {
    const other = 'zstack-cli check formal --expect pass -- true'
    expect(await change([{ ...CORE, checks: [other, VIOLATION] }], 'approve removing core check 1 from ' + POLICY_FILE)).toMatchObject({ code: 0, err: '', ran: [other, VIOLATION] })
    expect(await change([], 'approve removing core from ' + POLICY_FILE)).toMatchObject({ code: 0, err: '', ran: [] })
  })

  test('a new domain, and a new digest, run their checks without a line', async () => {
    const r = repo(null)
    r.commit({ [POLICY_FILE]: policy(CORE) })
    expect(await r.guard(['--range', r.range])).toMatchObject({ code: 0, ran: [PASS, VIOLATION] })
    const synced = (c: string): string => 'zstack-cli check formal --source src/a.ts --synced ' + c.repeat(64) + ' --expect pass -- true'
    const s = repo(policy({ ...CORE, checks: [synced('1'), VIOLATION] }))
    s.commit({ [POLICY_FILE]: policy({ ...CORE, checks: [synced('2'), VIOLATION] }) })
    expect(await s.guard(['--range', s.range])).toMatchObject({ code: 0, err: '', ran: [synced('2'), VIOLATION] })
  })
})

describe('R5: the checks of all touched domains share 300 s', () => {
  /** Each command takes this long and passes. */
  const slow = (seconds: number) => (): ProofResult => {
    setSystemTime(new Date(Date.now() + seconds * 1000))
    return OK
  }

  test('a check that starts or ends after them is a refusal, never a pass', async () => {
    const lib: PolicyDomain = { ...CORE, name: 'lib', checks: [PASS + ' -a', VIOLATION + ' -a'] }
    const r = repo(policy(CORE, lib))
    r.commit({ 'src/a.ts': '2\n' })
    expect((await r.guard(['--range', r.range], slow(70))).code).toBe(0)
    const got = await r.guard(['--range', r.range], slow(110))
    expect(got.code).toBe(1)
    expect(got.ran).toEqual([PASS, VIOLATION, PASS + ' -a'])
    expect(got.err.match(/COVERED: the checks of all touched domains stop after 300 s; not passed: /g)).toHaveLength(2)
    expect(got.out).toContain('covered: lib: not run at ')
  })

  test('the time left is what the command gets', async () => {
    const r = repo()
    r.commit({ 'src/a.ts': '2\n' })
    const limits: number[] = []
    const ctx = { cwd: r.git('rev-parse', '--show-toplevel'), env: { PATH: process.env['PATH'] }, stdout: () => {}, stderr: () => {} }
    setSystemTime(new Date('2026-12-26T00:00:00Z'))
    await runGuard(['--range', r.range], ctx, { ...defaultGuardDeps(ctx), runProof: (_, limit) => (limits.push(limit ?? 0), slow(100)()) })
    expect(limits.map((ms) => Math.ceil(ms / 1000))).toEqual([300, 200])
    expect(defaultGuardDeps(ctx).runProof('exec sleep 5', 200).code).not.toBe(0)
  })
})
