import { afterAll, describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runGuard } from '../../../src/plan/guard'
import { coveredDomains, lackedClasses, matchedDomains, parseProofPolicy, POLICY_FILE, policyLosses, type PolicyDomain } from '../../../src/plan/policy'

const PASS = 'zstack-cli check formal --expect pass -- bun a.fc.ts'
const VIOLATION = 'zstack-cli check formal --expect violation --violation-exit 10 -- bun a_broken.fc.ts'
const CORE: PolicyDomain = { name: 'core', globs: ['src/**'], class: 'property', checks: [PASS, VIOLATION] }
const text = (...domains: unknown[]): string => JSON.stringify({ version: 2, domains })
const V1 = '{"version":1,"rules":[{"glob":"src/**","class":"model"}]}'

describe('R1: the version 2 record', () => {
  test('a valid file parses to its domains', () => {
    const chained = { ...CORE, name: 'cli-2', class: 'model', checks: ['cd cli && bun src/cli.ts check formal --expect pass -- x && ' + VIOLATION] }
    expect(parseProofPolicy(text(CORE, chained))).toEqual([CORE, chained as PolicyDomain])
    expect(parseProofPolicy(text({ ...CORE, checks: [PASS, VIOLATION, 'bun test'] }))).toBeArrayOfSize(1)
    expect(parseProofPolicy(text())).toEqual([])
  })

  test.each<[string, string, string]>([
    ['invalid JSON', '{', 'invalid JSON'],
    ['a list', '[]', 'not a JSON object'],
    ['another version', '{"version":3,"domains":[]}', 'version is not 2'],
    ['no version', '{"domains":[]}', 'version is not 2'],
    ['an unknown top key', '{"version":2,"domains":[],"why":1}', 'unknown key why'],
    ['no domains', '{"version":2}', 'no domains'],
    ['domains not a list', '{"version":2,"domains":{}}', 'domains is not a list'],
    ['a domain that is no object', text('core'), 'domains[0]: not an object'],
    ['an unknown domain key', text({ ...CORE, why: 'x' }), 'domains[0]: unknown key why'],
    ['a missing domain key', text({ name: 'core', globs: ['src/**'], class: 'model' }), 'domains[0]: no checks'],
    ['a repeated name', text(CORE, { ...CORE, globs: ['lib/**'] }), 'domains[1]: name core is used twice'],
    ['a name with a space', text({ ...CORE, name: 'a b' }), 'domains[0]: name must match'],
    ['no glob', text({ ...CORE, globs: [] }), 'domains[0]: globs is not a list'],
    ['an empty glob', text({ ...CORE, globs: [''] }), 'domains[0]: globs is not a list'],
    ['a glob the matcher refuses', text({ ...CORE, globs: ['[[=a=]]'] }), 'domains[0]: glob [[=a=]]: '],
    ['an unknown class', text({ ...CORE, class: 'modle' }), 'domains[0]: class modle is not one of'],
    ['no check', text({ ...CORE, checks: [] }), 'domains[0]: checks is not a list'],
    ['no --expect pass', text({ ...CORE, checks: [VIOLATION] }), 'domains[0]: checks lacks a zstack-cli check formal --expect pass command'],
    ['no --expect violation', text({ ...CORE, checks: [PASS] }), 'domains[0]: checks lacks a zstack-cli check formal --expect violation command'],
    ['a violation check with no declared signal', text({ ...CORE, checks: [PASS, 'zstack-cli check formal --expect violation -- x'] }), 'domains[0]: checks lacks a zstack-cli check formal --expect violation command'],
    ['a wrapper whose exit status is thrown away', text({ ...CORE, checks: [PASS + ' || true', VIOLATION] }), 'domains[0]: checks lacks a zstack-cli check formal --expect pass command'],
    ['a check no p line can hold', text({ ...CORE, checks: [PASS + '\n', VIOLATION] }), 'domains[0]: check '],
  ])('%s is refused', (_name, policy, why) => {
    const parsed = parseProofPolicy(policy)
    expect(typeof parsed).toBe('string')
    expect(parsed as string).toStartWith(why)
  })
})

describe('matching, demand and losses', () => {
  const docs: PolicyDomain = { name: 'docs', globs: ['docs/**', 'README.md'], class: 'model', checks: [PASS, VIOLATION, 'bun test'] }

  test('matchedDomains: any glob of a domain matches; null paths match every domain', () => {
    expect(matchedDomains([CORE, docs], ['README.md'])).toEqual([docs])
    expect(matchedDomains([CORE, docs], ['lib/a.ts'])).toEqual([])
    expect(matchedDomains([CORE, docs], [])).toEqual([])
    expect(matchedDomains([CORE, docs], null)).toEqual([CORE, docs])
  })

  test('lackedClasses: every matched class the set does not list', () => {
    expect(lackedClasses([CORE, docs], ['output'])).toEqual(['property', 'model'])
    expect(lackedClasses([CORE], ['output', 'property'])).toEqual([])
    expect(lackedClasses([], [])).toEqual([])
  })

  test('coveredDomains: a glob of either side matches, or the entry itself changed; a domain gone from the head has nothing to run', () => {
    const wide = { ...CORE, globs: ['src/**', 'lib/**'] }
    const names = (before: PolicyDomain[], after: PolicyDomain[], ...paths: string[]): string[] => coveredDomains(before, after, paths).map((d) => d.name)
    expect(names([CORE, docs], [CORE, docs], 'src/a.ts')).toEqual(['core'])
    expect(names([CORE, docs], [docs, CORE], 'other.txt')).toEqual([])
    expect(names([wide], [CORE], 'other.txt')).toEqual(['core'])
    expect(names([], [CORE], POLICY_FILE)).toEqual(['core'])
    expect(names([CORE, docs], [docs], 'src/a.ts')).toEqual([])
  })

  test('policyLosses: a new digest is no loss; another source, a dropped source, a dropped digest or a changed command is', () => {
    const wrap = (options: string, cmd = 'true'): string => 'zstack-cli check formal' + options + ' --expect pass -- ' + cmd
    const digest = (c: string): string => ' --synced ' + c.repeat(64)
    const lost = (old: string, now: string): boolean => policyLosses([{ ...CORE, checks: [old, VIOLATION] }], [{ ...CORE, checks: [now, VIOLATION] }]).length > 0
    expect(lost(wrap(' --source a.ts' + digest('1')), wrap(' --source a.ts' + digest('2')))).toBe(false)
    expect(lost(wrap(''), wrap(' --source a.ts' + digest('1')))).toBe(true)
    expect(lost(wrap(' --source a.ts' + digest('1')), wrap(" --source 'b c.ts' --source a.ts" + digest('2')))).toBe(true)
    expect(lost(wrap(' --source a.ts' + digest('1')), wrap(''))).toBe(true)
    expect(lost(wrap(' --source a.ts --source b.ts' + digest('1')), wrap(' --source a.ts' + digest('2')))).toBe(true)
    expect(lost(wrap(' --source a.ts' + digest('1')), wrap(' --source a.ts' + digest('1'), 'false'))).toBe(true)
    // after -- the same words are arguments of the checker
    expect(lost(wrap('', 'lint' + digest('1')), wrap('', 'lint' + digest('2')))).toBe(true)
  })

  test('policyLosses: what the new policy takes away, never what it adds or reorders', () => {
    const more: PolicyDomain = { ...CORE, globs: ['lib/**', 'src/**'], class: 'proof', checks: ['bun test', VIOLATION, PASS] }
    expect(policyLosses([CORE], [docs, more])).toEqual([])
    expect(policyLosses([], [CORE])).toEqual([])
    expect(policyLosses([CORE, docs], [docs])).toEqual([{ part: 'core' }])
    expect(policyLosses([CORE], [{ ...CORE, name: 'kernel' }])).toEqual([{ part: 'core' }])
    const other = VIOLATION.replace('a_broken', 'b_broken')
    expect(policyLosses([docs], [{ ...docs, globs: ['docs/a/**', 'README.md'], class: 'property', checks: [PASS, other] }])).toEqual([
      { part: 'docs glob docs/**' },
      { part: 'docs class model' },
      { part: 'docs check 2', was: VIOLATION },
      { part: 'docs check 3', was: 'bun test' },
    ])
  })
})

describe('R2: a version 1 file', () => {
  const dirs: string[] = []
  afterAll(() => dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true })))

  type Change = { owner?: string; range?: boolean }
  /**
   * A repository whose default branch holds `base` as its policy; the result stages `next` (null deletes the file)
   * and runs the guard, over the committed change with `range` (without the checks: covered.test.ts). `owner` adds a plan with that owner decision line.
   */
  function staged(base: string | null): (next: string | null, change?: Change) => Promise<{ code: number; err: string }> {
    const dir = mkdtempSync(join(tmpdir(), 'zstack-cli-policy-'))
    dirs.push(dir)
    const env = { PATH: process.env['PATH'], HOME: dir, GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com' }
    const git = (...args: string[]): string => {
      const r = Bun.spawnSync(['git', ...args], { cwd: dir, env, stderr: 'pipe' })
      if (r.exitCode !== 0) throw new Error('git ' + args.join(' ') + ': ' + r.stderr.toString())
      return r.stdout.toString().trim()
    }
    const put = (policy: string, path = POLICY_FILE): void => {
      mkdirSync(join(dir, path, '..'), { recursive: true })
      writeFileSync(join(dir, path), policy)
      git('add', path)
    }
    git('init', '-q', '-b', 'master')
    if (base !== null) put(base)
    git('commit', '-q', '--allow-empty', '-m', 'chore: init')
    git('update-ref', 'refs/remotes/origin/master', 'HEAD')
    const start = git('rev-parse', 'HEAD')
    return async (next, { owner, range = false } = {}) => {
      if (next === null) git('rm', '-q', '-f', POLICY_FILE)
      else put(next)
      if (owner !== undefined) {
        const block = '---\nzhrn-plan: 1\nlane: normal\nbase: ' + start + ' rc=0\nphase: build\np: build 1 output,unit\ttest -f a\n---\n'
        put(block + '# demo\n\n## Log\n- 2026-12-24T00:00:00Z — build — decision — owner 2026-12-24: ' + owner + '\n', '.monows/plans/active/demo.md')
      }
      if (range) git('commit', '-q', '-m', 'chore: policy')
      let err = ''
      const code = await runGuard(range ? ['--range', start + '..HEAD', '--no-proofs'] : ['--staged'], { cwd: dir, env, stdout: () => {}, stderr: (s) => { err += s } })
      return { code, err }
    }
  }

  test('is refused with the edit that turns it into version 2', () => {
    const why = parseProofPolicy(V1) as string
    expect(why).toStartWith('version 1 is no longer read; set "version" to 2, rename "rules" to "domains", and replace each {"glob":"<glob>","class":"<class>"} with ')
    const entry = why.slice(why.indexOf(' with ') + ' with '.length)
    const filled = entry.replace('<name>', 'core').replace('<glob>', 'src/**').replace('<class>', 'model').replaceAll('<cmd>', 'x').replace('<n>', '10')
    expect(parseProofPolicy(text(JSON.parse(filled)))).toBeArrayOfSize(1)
  })

  test('the guard refuses a diff that adds one, and passes a diff that replaces it with a valid version 2', async () => {
    const added = await staged(null)(V1)
    expect(added.code).toBe(1)
    expect(added.err).toStartWith('refused: ' + POLICY_FILE + ': POLICY: the new ' + POLICY_FILE + ' does not parse: version 1 is no longer read; ')
    const replace = staged(V1)
    expect(await replace(text(CORE))).toEqual({ code: 0, err: '' })
    expect((await replace(text({ ...CORE, checks: [PASS] }))).code).toBe(1)
  })

  describe.each([['--staged', false], ['--range', true]])('%s', (_mode, range) => {
    const approval = 'approve removing the version 1 rules from ' + POLICY_FILE
    test.each<[string, string | null]>([
      ['deleting it', null],
      ['replacing it with an empty domains list', text()],
    ])('%s needs the owner line', async (_name, next) => {
      const bare = await staged(V1)(next, { range })
      expect(bare.code).toBe(1)
      expect(bare.err).toStartWith('refused: ' + POLICY_FILE + ': POLICY WEAKEN: removes the version 1 rules without an owner decision line "' + approval + '"')
      expect(bare.err).toContain('; next: write them as version 2 domains in ' + POLICY_FILE + ', or the owner runs zstack-cli plan log <phase> decision "owner <date>: ' + approval + '"')
      expect((await staged(V1)(next, { range, owner: 'approve removing core from ' + POLICY_FILE })).code).toBe(1)
      expect(await staged(V1)(next, { range, owner: approval })).toEqual({ code: 0, err: '' })
    })

    test('replacing it with a version 2 that has domains needs none', async () => {
      expect(await staged(V1)(text(CORE), { range })).toEqual({ code: 0, err: '' })
    })

    describe('a base with a glob the matcher now refuses', () => {
      const old = { ...CORE, globs: ['@(a|b)/**', 'src/**'] }
      const other = { ...CORE, name: 'other' }
      test.each<[string, string | null, string]>([
        ['emptying it', text(), 'core'],
        ['deleting it', null, 'core'],
        ['dropping that domain', text(other), 'core'],
        ['dropping another domain', text({ ...CORE }), 'other'],
        ['dropping its readable glob', text({ ...CORE, globs: ['a/**'] }, other), 'core glob src/**'],
      ])('%s needs the owner line', async (_name, next, part) => {
        const base = text(old, other)
        const bare = await staged(base)(next, { range })
        expect(bare.code).toBe(1)
        expect(bare.err).toContain('POLICY WEAKEN: removes ' + part + ' without an owner decision line')
      })

      test('replacing only that glob needs none, and the owner line lets the domain go', async () => {
        expect(await staged(text(old))(text({ ...CORE, globs: ['a/**', 'b/**', 'src/**'] }), { range })).toEqual({ code: 0, err: '' })
        expect(await staged(text(old))(text(), { range, owner: 'approve removing core from ' + POLICY_FILE })).toEqual({ code: 0, err: '' })
      })
    })

    test.each<[string, string | null]>([
      ['repairing', text(CORE)],
      ['emptying', text()],
      ['deleting', null],
    ])('%s a base policy with invalid JSON needs none', async (_name, next) => {
      expect(await staged('{"version":2,')(next, { range })).toEqual({ code: 0, err: '' })
    })
  })
})
