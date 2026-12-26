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
/** What --staged and --range say of the staged step: 'refused' only for the rule on a missing block. */
async function refused(r: Repo): Promise<string[]> {
  const say = ({ code, err }: Result): string => (code === 1 && err.startsWith('refused: alpha block: a plan without a zhrn-plan block cannot be added or changed; next: ') ? 'refused' : code + ' ' + err)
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

/** The command a refusal prints after "next: ". */
const next = ({ err }: Result): string => /; next: (.*)\n/.exec(err)?.[1] ?? ''
const zhrn = (r: Repo, command: string): Promise<Result> => {
  expect(command).toStartWith('zhrn plan ')
  const [verb = '', ...args] = command.split(' ').slice(2)
  return r.verb(verb, ...args)
}
const LANE = /^lane: (.*)$/m
const bare = (lane: string | null): string => (lane === null ? '# alpha\n' : '---\nstatus: active\nlane: ' + lane + '\n---\n# alpha\n') + '\n## Goal\n- outcome: x\n\n## Log\n\n## Validation\n'

describe('an old plan keeps its lane when it gets a block', () => {
  for (const lane of ['tiny', 'normal', 'high-risk']) {
    test('the command migrate prints for a ' + lane + ' plan without phases, run as printed, is accepted', async () => {
      const r = withOld(bare(lane))
      const refused = await r.verb('migrate')
      expect(refused.code).toBe(1)
      expect(await zhrn(r, next(refused))).toMatchObject({ code: 0, err: '' })
      r.git('add', PLAN)
      expect(await r.guard()).toEqual(ACCEPTED)
      expect(LANE.exec(r.read())?.[1]).toBe(lane)
      expect(r.read()).toEndWith(bare(lane))
    })
  }
  const lower: [string, string][] = [['high-risk', 'normal'], ['high-risk', 'tiny'], ['normal', 'tiny'], ['High-Risk', 'normal'], ['high-risk # payments', 'normal']]
  for (const [was, now] of lower) {
    test('refuses ' + now + ' over lane: ' + was + ', from the verb and by hand', async () => {
      const r = withOld(bare(was))
      const shown = await r.verb('new', 'alpha', '--lane', now, '--phase', 'main', '--classes', 'output,unit', '--proof', 'test -f app.txt')
      expect(shown.code).toBe(1)
      expect(r.read()).toBe(bare(was))
      expect((await zhrn(r, next(shown))).code).toBe(0)
      r.git('add', PLAN)
      expect(await r.guard()).toEqual(ACCEPTED)
      r.put(PLAN, planText(['lane: ' + now], bare(was)))
      const result = await r.guard()
      expect(result.code).toBe(1)
      expect(result.err).toStartWith('refused: alpha lane: ')
    })
  }
  test('refuses it when the same commit edits the old header, with phases and without', async () => {
    const phases = (lane: string, check: string): string => old(check).replace('lane: normal', 'lane: ' + lane)
    for (const [before, after] of [[bare('high-risk'), planText(['lane: normal'], bare('normal'))], [phases('high-risk', 'see the script'), migrate(phases('normal', '`test -f app.txt`'))]] as const) {
      const r = withOld(before)
      r.put(PLAN, after)
      expect((await r.guard()).err).toStartWith('refused: alpha lane: ')
    }
  })
  test('accepts a higher lane, and any lane where the old text names none', async () => {
    for (const [was, now] of [['normal', 'high-risk'], [null, 'tiny']] as const) {
      const r = withOld(bare(was))
      expect((await r.verb('new', 'alpha', '--lane', now)).code).toBe(0)
      r.git('add', PLAN)
      expect(await r.guard()).toEqual(ACCEPTED)
    }
  })
  test('for a plan with phases migrate names itself, after the fix', async () => {
    const r = withOld(old('see the script'))
    const refused = await r.verb('migrate')
    expect(refused.err).toContain('has no backticked proof')
    expect(next(refused)).toBe('zhrn plan migrate --plan alpha')
    r.put(PLAN, old())
    expect((await zhrn(r, next(refused))).code).toBe(0)
    r.git('add', PLAN)
    expect(await r.guard()).toEqual(ACCEPTED)
  })
})

describe('the printed steps lead out of a refusal', () => {
  const closed = (): string => old('`test -f app.txt`', 'APPROVED').replace('status: active', 'status: completed')
  /** Runs the steps of a refusal as printed. */
  async function follow(r: Repo, refused: Result): Promise<void> {
    expect(refused.code).toBe(1)
    for (const step of next(refused).split(', then ')) {
      if (step.startsWith('zhrn ')) expect((await zhrn(r, step)).code).toBe(0)
      else expect(Bun.spawnSync(step.split(' '), { cwd: r.dir }).exitCode).toBe(0)
    }
    r.git('add', '-A')
  }
  test('a closed old plan that changed goes back to what it was', async () => {
    const r = withOld(closed(), DONE)
    const from = r.git('rev-parse', 'HEAD')
    const edit = closed().replace('# alpha', '# Alpha')
    r.put(DONE, edit)
    await follow(r, await r.guard())
    expect(r.git('status', '--porcelain')).toBe('')
    r.put(DONE, edit)
    r.commit()
    await follow(r, await r.guard('--range', from + '..HEAD', '--no-proofs'))
    r.commit()
    expect(r.git('diff', from, 'HEAD')).toBe('')
    expect((await r.guard('--range', from + '..HEAD', '--no-proofs')).code).toBe(0)
  })
  for (const [name, verdict] of [['with an approval', 'APPROVED'], ['without one', undefined]] as const) {
    test('an old plan added or moved to completed/ ' + name + ' becomes an active plan with a block', async () => {
      for (const start of [repo, () => withOld(old('`test -f app.txt`', verdict))]) {
        const r = start()
        const from = r.git('rev-parse', 'HEAD')
        r.git('rm', '-rq', '--ignore-unmatch', '.monows/plans/active')
        r.put(DONE, old('`test -f app.txt`', verdict))
        await follow(r, await r.guard())
        expect(await r.guard()).toMatchObject({ code: 0, err: '' })
        r.commit()
        expect((await r.guard('--range', from + '..HEAD', '--no-proofs')).code).toBe(0)
        expect((await r.verb('next')).code).toBe(0)
      }
    })
  }
  test('a lower lane written by hand', async () => {
    const r = withOld(old().replace('lane: normal', 'lane: high-risk'))
    r.put(PLAN, migrate(r.read()).replace('lane: high-risk', 'lane: tiny'))
    await follow(r, await r.guard())
    expect(LANE.exec(r.read())?.[1]).toBe('high-risk')
    expect(await r.guard()).toEqual(ACCEPTED)
  })
  test('an active old plan is sent to migrate', async () => {
    const r = repo()
    r.put(PLAN, old())
    expect(next(await r.guard())).toBe('zhrn plan migrate --plan alpha')
  })
})
