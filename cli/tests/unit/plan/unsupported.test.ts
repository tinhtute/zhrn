import { describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runGuard } from '../../../src/plan/guard'

// A plan in a format version this zhrn does not know is refused, never read as a plan without a block.
const PATH = '.monows/plans/active/demo.md'
const DONE = '.monows/plans/completed/demo.md'
const RULE = 'this zhrn reads only zhrn-plan: 1 on line 2, install a newer zhrn; next: zhrn --version, then install the zhrn release that wrote this plan\n'
const refused = (where = ''): string => 'refused: demo zhrn-plan: line 2' + where + ': ' + RULE

const plan = (version: string, body = '# demo\n'): string =>
  '---\nzhrn-plan: ' + version + '\nlane: tiny\nphase: build\np: build 1 output\ttest -f README.md\n---\n' + body
const V1 = plan('1')
const V2 = plan('2')
const OLD_SHAPE = '---\nstatus: active\nlane: tiny\n---\n# demo\n\n## Validation\n'

function repo() {
  const dir = mkdtempSync(join(tmpdir(), 'zhrn-unsupported-'))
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

describe('zhrn plan guard refuses an unknown format version', () => {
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

  test('version 1, and a five-section plan, are still read', async () => {
    for (const text of [V1, OLD_SHAPE]) {
      const r = repo()
      r.stage(text)
      expect(await r.guard('--staged')).toEqual({ code: 0, err: '' })
    }
  })
})
