// R6: the guard refuses a commit that adds or edits a plan without a block.
import { afterAll, describe, expect, test } from 'bun:test'
import { migrate } from '../../../src/plan/migrate'
import { removeTempDirs } from '../../helpers'
import { PLAN, planText, repo, SHA, type Repo, type Result } from './contract-fixture'

afterAll(removeTempDirs)

const DONE = '.monows/plans/completed/alpha.md'

/** A five-section plan that migrate accepts; check is the text of its phase check. */
const old = (check = '`test -f app.txt`', verdict = 'REQUEST_CHANGES'): string => [
  '---', 'status: active', 'lane: normal', '---', '# alpha', '',
  '## Phases', '- phase_slug: `build`', '  - phase check: ' + check, '',
  '## Log', '- 2026-01-01T00:00:00Z — build — baseline: ' + SHA + ' rc=0', '- 2026-01-01T00:00:00Z — build — decision — keep it small', '',
  '## Validation', '',
  '- 2026-01-01T00:00:00Z — phase `build` — verdict: ' + verdict + ' — mode: gate', '  - judge: same-session', '  - judge_model: opus', '  - judged_sha: ' + SHA, '',
].join('\n')

/** The old plan is already in history, from before this rule. */
function withOld(text = old(), path = PLAN): Repo {
  const r = repo()
  r.put(path, text)
  r.commit()
  return r
}
/** What --staged and --range say of the staged step: 'refused' only when the refusal names the migrate command. */
async function refused(r: Repo): Promise<string[]> {
  const say = ({ code, err }: Result): string => (code === 1 && err.startsWith('refused: alpha') && err.includes('zhrn plan migrate --plan alpha') ? 'refused' : code + ' ' + err)
  const staged = await r.guard()
  const from = r.git('rev-parse', 'HEAD')
  r.commit()
  return [say(staged), say(await r.guard('--range', from + '..HEAD', '--no-proofs'))]
}
const REFUSED = ['refused', 'refused']
const ACCEPTED = { code: 0, out: '', err: '' }

describe('R6: a plan without a block', () => {
  test('refuses a new one, in active and in completed', async () => {
    for (const path of [PLAN, DONE]) {
      const r = repo()
      r.put(path, old())
      expect(await refused(r)).toEqual(REFUSED)
    }
  })
  test('refuses a new one with no history in it at all', async () => {
    const r = repo()
    r.put(PLAN, '# alpha\n\n## Goal\n- outcome: x\n')
    expect(await refused(r)).toEqual(REFUSED)
  })
  test('refuses an edit, also one that only adds', async () => {
    for (const path of [PLAN, DONE]) {
      const r = withOld(old(), path)
      r.put(path, old() + '- a new line\n')
      expect(await refused(r)).toEqual(REFUSED)
    }
  })
  test('refuses the move to completed while the block is missing', async () => {
    const r = withOld()
    r.put(DONE, old())
    r.git('rm', '-q', '--cached', PLAN)
    expect((await r.guard()).code).toBe(1)
  })

  test('accepts a new plan that is a draft block', async () => {
    const r = repo()
    r.put(PLAN, planText(['lane: normal']))
    expect(await r.guard()).toEqual(ACCEPTED)
  })
  test('accepts one that a merge parent holds byte for byte, and no other', async () => {
    const r = repo()
    r.git('checkout', '-q', '-b', 'side')
    r.put(PLAN, old())
    const side = r.commit()
    r.git('checkout', '-q', 'master')
    r.put(PLAN, old())
    expect(await r.guard('--staged', side)).toMatchObject({ code: 0, err: '' })
    r.put(PLAN, old() + 'x\n')
    expect((await r.guard('--staged', side)).code).toBe(1)
  })
  test('accepts migrate in place', async () => {
    const r = withOld()
    r.put(PLAN, migrate(old()))
    expect(await r.guard()).toEqual(ACCEPTED)
  })
  test('accepts what the migrate verb writes, also where a no-break space ends a field', async () => {
    // An approval taken for a new one would run its proof, which fails today.
    const text = old('`test -f gone.txt`', 'APPROVED').replace('judge_model: opus', 'judge_model: opus\u00a0(second run)')
    const r = withOld(text)
    expect((await r.verb('migrate')).code).toBe(0)
    expect(r.read()).toContain('\nv: build 1 APPROVED gate same-session opus ')
    r.git('add', PLAN)
    expect(await r.guard()).toEqual(ACCEPTED)
  })
  test('an old plan in history does not stop a commit that leaves it alone', async () => {
    const r = withOld()
    r.put('app.txt', 'v2\n')
    expect(await r.guard()).toEqual(ACCEPTED)
  })
  test('README.md of both plan folders is exempt, new and edited; another file there is not', async () => {
    for (const dir of ['active', 'completed']) {
      const r = repo()
      const at = '.monows/plans/' + dir + '/'
      for (const text of ['# Plans\n', '# Plans\n\nMore.\n']) {
        r.put(at + 'README.md', text)
        expect(await r.guard()).toEqual(ACCEPTED)
        r.commit()
      }
      r.put(at + 'README2.md', '# x\n')
      expect((await r.guard()).code).toBe(1)
    }
  })
})

describe('R6: an old plan that migrate refuses can be fixed and migrated in one commit', () => {
  const broken = old('see the script')

  test('the fixture is one migrate refuses, and its fix is not', () => {
    expect(() => migrate(broken)).toThrow()
    expect(() => migrate(old())).not.toThrow()
  })
  test('accepts the fix with its migration', async () => {
    const r = withOld(broken)
    r.put(PLAN, migrate(old()))
    expect(await r.guard()).toEqual(ACCEPTED)
  })
  test('refuses a fix that adds a verdict nobody judged', async () => {
    const r = withOld(broken)
    const entry = '- 2026-01-02T00:00:00Z — phase `build` — verdict: APPROVED — mode: gate\n  - `true`\n  - judge: same-session\n  - judge_model: opus\n  - judged_sha: ' + SHA + '\n'
    r.put(PLAN, migrate(old() + entry))
    const result = await r.guard()
    expect(result.code).toBe(1)
    expect(result.err).toContain('the fix of an old plan adds a Validation entry')
  })
  test('refuses the same step when it drops or rewrites history', async () => {
    const decision = '- 2026-01-01T00:00:00Z — build — decision — keep it small\n'
    for (const text of [old(undefined, 'APPROVED'), old().replace(decision, ''), old().slice(0, old().indexOf('- 2026-01-01T00:00:00Z — phase'))]) {
      const r = withOld(broken)
      r.put(PLAN, migrate(text))
      const result = await r.guard()
      expect(result.code).toBe(1)
      expect(result.err).toContain('append-only')
    }
  })
})

describe('R6: an old plan without phases becomes a draft', () => {
  const BARE = '---\nstatus: active\nlane: normal\n---\n# alpha\n\n## Goal\n- outcome: x\n\n## Log\n- 2026-01-01T00:00:00Z — none — decision — keep it small\n\n## Validation\n'

  for (const [name, text] of [['with a lane', BARE], ['without frontmatter', BARE.slice(BARE.indexOf('# alpha'))]] as const) {
    test('accepts what zhrn plan new writes over one ' + name, async () => {
      const r = withOld(text)
      expect((await r.verb('new', 'alpha', '--lane', 'normal')).code).toBe(0)
      r.git('add', PLAN)
      expect(await r.guard()).toEqual(ACCEPTED)
    })
  }
  test('refuses it over a plan with a phase or a verdict', async () => {
    const verdict = old().slice(old().indexOf('- 2026-01-01T00:00:00Z — phase'))
    const phases = (line: string): string => BARE.replace('## Log', '## Phases\n' + line + '\n\n## Log')
    const texts = [old('see the script'), BARE + verdict, phases('- phase_slug: `build`'), phases('- **phase_slug**: build'), BARE.replace('## Validation', '### validation') + '* verdict: APPROVED\n', BARE + '- approved by the owner\n', BARE.replace('## Log', '## Review\n| Verdict | fine |\n\n## Log'), BARE.replace('## Log', '## Review\nPhase_Slug: build\n\n## Log')]
    for (const text of texts) {
      const r = withOld(text)
      r.put(PLAN, planText(['lane: normal'], text))
      const result = await r.guard()
      expect(result.code).toBe(1)
      expect(result.err).toContain('a block was added over an old-shape plan')
    }
  })
  test('refuses it when the same commit takes the phase or the verdict out', async () => {
    for (const text of [BARE.replace('## Log', '- phase_slug: `build`\n\n## Log'), BARE.replace('## Validation', '## validation\n* verdict: APPROVED')]) {
      const r = withOld(text)
      r.put(PLAN, planText(['lane: normal'], BARE))
      expect((await r.guard()).err).toContain('a block was added over an old-shape plan')
    }
  })
  test('refuses it when a decision loses its second line, accepts a skeleton filled in the same commit', async () => {
    const text = BARE.replace('## Log', '- authority: <owner decision, spec>\n\n## Log ').replace('small\n', 'small\n  and fast\n').replace('decision —', 'Decision —')
    for (const [from, to, code] of [['\n  and fast', '', 1], ['<owner decision, spec>', 'owner', 0]] as const) {
      const r = withOld(text)
      r.put(PLAN, planText(['lane: normal'], text.replace(from, to)))
      expect((await r.guard()).code).toBe(code)
    }
  })
  test('refuses it when a decision without a date is dropped, or one under another entry', async () => {
    for (const line of ['- decision: use sqlite', '- **Blocked**: the api', '- 2026-01-02T00:00:00Z — none — note — a day\n  - decision: use sqlite']) {
      const text = BARE.replace('\n\n## Validation', '\n' + line + '\n\n## Validation')
      const r = withOld(text)
      r.put(PLAN, planText(['lane: normal'], text.replace(line.split('\n').at(-1) + '\n', '')))
      expect((await r.guard()).err).toContain('a block was added over an old-shape plan')
    }
  })
  test('accepts more Log lines below a decision that ends the file, and an approval in prose', async () => {
    const text = BARE.replace('- outcome: x', '- outcome: x, APPROVED by the owner').replace('\n\n## Validation\n', '\n')
    const r = withOld(text)
    r.put(PLAN, planText(['lane: normal'], text + '- 2026-01-02T00:00:00Z — none — decision — more\n'))
    expect(await r.guard()).toEqual(ACCEPTED)
  })
  test('refuses it when a decision is dropped, also from a section no reader takes', async () => {
    for (const text of [BARE.replace('## Log', '## Log '), BARE.replace('## Log', '## Log ').replace('decision', 'blocked'), BARE.replaceAll('\n', '\r\n')]) {
      const r = withOld(text)
      r.put(PLAN, planText(['lane: normal'], text.replace(/- 2026[^\n]*\n/, '')))
      expect((await r.guard()).err).toContain('a block was added over an old-shape plan')
    }
    const r = withOld(BARE)
    r.put(PLAN, planText(['lane: normal'], BARE.replace(/- 2026.*\n/, '')))
    expect((await r.guard()).err).toContain('append-only')
  })
})
