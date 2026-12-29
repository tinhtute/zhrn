import { describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runGuard } from '../../../src/plan/guard'
import { runMergeWith } from '../../../src/plan/merge'
import { MigrateError, planMigration } from '../../../src/plan/migrate'
import { EXIT, PLAN_VERBS, type VerbName } from '../../../src/plan/types'
import { runVerbWith } from '../../../src/plan/verbs'

// A plan in a format version this zstack-cli does not know is refused, never read as a plan without a block.
const PATH = '.monows/plans/active/demo.md'
const DONE = '.monows/plans/completed/demo.md'
const RULE = 'this zstack-cli reads only zhrn-plan: 1 on line 2, install a newer zstack-cli; next: zstack-cli --version, then install the zstack-cli release that wrote this plan\n'
const refused = (where = ''): string => 'refused: demo zhrn-plan: line 2' + where + ': ' + RULE

const plan = (version: string, body = '# demo\n'): string =>
  '---\nzhrn-plan: ' + version + '\nlane: tiny\nphase: build\np: build 1 output\ttest -f README.md\n---\n' + body
const V1 = plan('1')
const V2 = plan('2')
const OLD_SHAPE = '---\nstatus: active\nlane: tiny\n---\n# demo\n\n## Validation\n'

function repo() {
  const dir = mkdtempSync(join(tmpdir(), 'zstack-cli-unsupported-'))
  const env = { PATH: process.env['PATH'], HOME: dir, GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com' }
  const git = (...args: string[]): string => {
    const run = Bun.spawnSync(['git', ...args], { cwd: dir, env, stdout: 'pipe', stderr: 'pipe' })
    if (run.exitCode !== 0) throw new Error('git ' + args.join(' ') + ': ' + run.stderr.toString())
    return run.stdout.toString().trim()
  }
  const stage = (text: string, path = PATH): void => {
    mkdirSync(join(dir, path, '..'), { recursive: true })
    writeFileSync(join(dir, path), text)
    git('add', path)
  }
  const commit = (text: string): string => {
    stage(text)
    git('commit', '-q', '-m', 'docs(plan): demo')
    return git('rev-parse', 'HEAD')
  }
  const guard = async (...args: string[]): Promise<{ code: number; err: string }> => {
    let err = ''
    return { code: await runGuard(args, { cwd: dir, env, stdout: () => {}, stderr: (text) => void (err += text) }), err }
  }
  git('init', '-q', '-b', 'master')
  writeFileSync(join(dir, 'README.md'), 'x\n')
  git('add', '.')
  git('commit', '-q', '-m', 'chore: init')
  git('update-ref', 'refs/remotes/origin/master', 'HEAD')
  return { dir, git, stage, commit, guard }
}

/** [name, the committed plan (null: none), the plan after the change (null: deleted), the refused side] */
const SIDES: [string, string | null, string | null, string][] = [
  ['a new plan', null, V2, ''],
  ['a block changed to it', V1, V2, ''],
  ['a five-section plan changed to it', OLD_SHAPE, V2, ''],
  ['a marker below line 2', null, '---\nlane: tiny\nzhrn-plan: 1\n---\n', ''],
  ['a committed one taken back to version 1', V2, V1, ' of the committed plan'],
  ['a committed one whose block is removed', V2, '# demo\n', ' of the committed plan'],
  ['a committed one emptied', V2, '', ' of the committed plan'],
  ['a committed one deleted', V2, null, ' of the deleted plan'],
]

describe('zstack-cli plan guard refuses an unknown format version', () => {
  for (const [name, before, after, where] of SIDES) {
    test('--staged and --range: ' + name, async () => {
      const r = repo()
      if (before !== null) r.commit(before)
      const base = r.git('rev-parse', 'HEAD')
      if (after === null) r.git('rm', '-q', PATH)
      else r.stage(after)
      const text = refused(where).replace('line 2', name === 'a marker below line 2' ? 'line 3' : 'line 2')
      expect(await r.guard('--staged')).toEqual({ code: 1, err: text })
      r.git('commit', '-q', '-m', 'docs(plan): change')
      expect(await r.guard('--range', base + '..HEAD')).toEqual({ code: 1, err: text })
      expect(await r.guard('--range', base + '..HEAD', '--no-proofs')).toEqual({ code: 1, err: text })
    })
  }

  test('--staged and --range: the close move of a committed one', async () => {
    const r = repo()
    const base = r.commit(V2)
    mkdirSync(join(r.dir, DONE, '..'), { recursive: true })
    r.git('mv', PATH, DONE)
    expect(await r.guard('--staged')).toEqual({ code: 1, err: refused() })
    r.stage(V1, DONE)
    expect(await r.guard('--staged')).toEqual({ code: 1, err: refused(' of the committed plan') })
    r.git('commit', '-q', '-m', 'docs(plan): close')
    expect(await r.guard('--range', base + '..HEAD')).toEqual({ code: 1, err: refused(' of the committed plan') })
  })

  test('--staged: a merge parent, as an argument and from MERGE_HEAD', async () => {
    const r = repo()
    r.commit(V1)
    r.git('checkout', '-q', '-b', 'side')
    const side = r.commit(V2)
    r.git('checkout', '-q', 'master')
    r.stage(plan('1', '# demo, merged\n'))
    expect(await r.guard('--staged')).toEqual({ code: 0, err: '' })
    expect(await r.guard('--staged', side)).toEqual({ code: 1, err: refused(' of a merge parent') })
    writeFileSync(join(r.dir, '.git', 'MERGE_HEAD'), side + '\n')
    expect(await r.guard('--staged')).toEqual({ code: 1, err: refused(' of a merge parent') })
  })

  for (const mode of ['prepare', 'check']) {
    test('--trailer ' + mode + ': either side, and the message stays unchanged', async () => {
      const r = repo()
      const message = join(r.dir, 'MSG')
      writeFileSync(message, 'docs(plan): demo\n')
      r.stage(V2)
      expect(await r.guard('--trailer', mode, message)).toEqual({ code: 1, err: refused() })
      r.git('commit', '-q', '-m', 'docs(plan): demo')
      r.stage(V1)
      expect(await r.guard('--trailer', mode, message)).toEqual({ code: 1, err: refused(' of the committed plan') })
      expect(readFileSync(message, 'utf8')).toBe('docs(plan): demo\n')
    })
  }

  test('version 1 is still read, and a five-section plan is refused for its missing block, not for a version', async () => {
    const r = repo()
    r.stage(V1)
    expect(await r.guard('--staged')).toEqual({ code: 0, err: '' })
    r.stage(OLD_SHAPE)
    expect(await r.guard('--staged')).toEqual({ code: 1, err: 'refused: demo block: a plan without a zhrn-plan block cannot be added or changed; next: zstack-cli plan migrate --plan demo\n' })
  })
})

describe('every plan verb refuses an unknown format version and leaves the file unchanged', () => {
  const text = plan('2', '# demo\n\n## Log\n- x\n')
  const phases = ['--lane', 'tiny', '--phase', 'build', '--classes', 'output', '--proof', 'true']
  const args: Record<VerbName, string[]> = {
    next: [], status: [], close: [], base: [], migrate: [],
    new: ['demo', ...phases],
    gate: ['build', '--verdict', 'APPROVED', '--mode', 'gate', '--judge', 'independent', '--judge-model', 'opus'],
    amend: ['build', '--classes', 'output', '--proof', 'true'],
    abandon: ['--reason', 'dropped'],
    block: ['build'],
    unblock: ['build'],
    log: ['build', 'start', 'x'],
    baseline: ['--', 'true'],
    lock: ['--until', 'live', '--decides', 'owner', '--accepts', 'client', '--by', 'owner'],
    answer: ['deploy', 'yes', '--by', 'owner', '--sha', 'c'.repeat(40)],
    'may-deploy': ['--sha', 'c'.repeat(40)],
  }
  const call = async (verb: VerbName, before: string, during: (path: string) => void = () => {}) => {
    const root = mkdtempSync(join(tmpdir(), 'zstack-cli-unsupported-'))
    const path = join(root, PATH)
    mkdirSync(join(root, '.git'))
    mkdirSync(join(path, '..'), { recursive: true })
    writeFileSync(path, before)
    let out = ''
    let ran = 0
    const proof = async (): Promise<number> => (ran++, during(path), 0)
    const ctx = { cwd: root, env: {}, stdout: (t: string) => void (out += t), stderr: (t: string) => void (out += t) }
    const code = await runVerbWith(verb, args[verb], ctx, { resolveHead: async () => 'c'.repeat(40), runProof: proof, runBaseline: proof, migrate: planMigration })
    return { code, out, ran, files: readdirSync(join(path, '..')), text: readFileSync(path, 'utf8') }
  }
  const REFUSED = { code: EXIT.REFUSED, out: 'refused: zhrn-plan: line 2: this zstack-cli reads only zhrn-plan: 1 on line 2, install a newer zstack-cli; next: zstack-cli --version\n', files: ['demo.md'], text }

  for (const verb of PLAN_VERBS) {
    test(verb, async () => {
      expect(await call(verb, text)).toEqual({ ...REFUSED, ran: 0 })
    })
  }

  test('new and baseline: the version changed while the commands ran', async () => {
    const change = (path: string): void => writeFileSync(path, text)
    expect(await call('new', '# demo\n', change)).toEqual({ ...REFUSED, ran: 1 })
    expect(await call('baseline', text.replace('zhrn-plan: 2', 'zhrn-plan: 1'), change)).toMatchObject({ code: EXIT.REFUSED, files: ['demo.md'], text })
  })
})

test('merge refuses an unknown format version on any side, and leaves %A unchanged', () => {
  const dir = mkdtempSync(join(tmpdir(), 'zstack-cli-unsupported-'))
  const [O, A, B] = ['o', 'a', 'b'].map((name) => join(dir, name)) as [string, string, string]
  for (const [name, o, a, b] of [['ancestor', V2, V1, V1], ['ours', V1, V2, V1], ['theirs', V1, V1, V2], ['ancestor', V2, V2, V2 + 'x\n'], ['theirs', '# demo\n', '# demo\n', V2]] as const) {
    writeFileSync(O, o)
    writeFileSync(A, a)
    writeFileSync(B, b)
    let err = ''
    expect(runMergeWith({ stderr: (text) => void (err += text) }, O, A, B, PATH)).toBe(EXIT.REFUSED)
    expect(err).toStartWith('refused: zhrn-plan: ' + name + ' line 2: this zstack-cli reads only zhrn-plan: 1')
    expect(readFileSync(A, 'utf8')).toBe(a)
  }
})

test('planMigration refuses an unknown format version', () => {
  // each text is a whole five-section plan apart from its version line, so only the version check refuses it
  const body = '# demo\n\n## Phases and Verification\n- phase_slug: `build`\n  - phase check: `test -f README.md`\n'
  expect(planMigration('---\nstatus: active\nlane: tiny\n---\n' + body).block.phases).toEqual([{ name: 'build', after: [] }])
  for (const text of [V2 + body, '---\nzhrn-plan: 2\nlane: tiny\n---\n' + body, '---\nstatus: active\nlane: tiny\nzhrn-plan: 2\n---\n' + body]) {
    expect(() => planMigration(text)).toThrow(new MigrateError('block', 'the plan already opens with a zhrn-plan block'))
  }
})
