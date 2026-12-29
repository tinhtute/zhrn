// R6: the guard refuses a commit that adds or edits a plan without a block.
import { afterAll, describe, expect, test } from 'bun:test'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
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
    test('accepts what zstack-cli plan new writes over one ' + name, async () => {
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
const zstackCli = (r: Repo, command: string): Promise<Result> => {
  expect(command).toStartWith('zstack-cli plan ')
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
      expect(await zstackCli(r, next(refused))).toMatchObject({ code: 0, err: '' })
      r.git('add', PLAN)
      expect(await r.guard()).toEqual(ACCEPTED)
      expect(LANE.exec(r.read())?.[1]).toBe(lane)
      expect(r.read()).toEndWith(bare(lane))
    })
  }
  const lower: [string, string][] = [['high-risk', 'normal'], ['high-risk', 'tiny'], ['normal', 'tiny'], ['High-Risk', 'normal'], ['high-risk # payments', 'normal'], ['standard', 'normal']]
  for (const [was, now] of lower) {
    test('refuses ' + now + ' over lane: ' + was + ', from the verb and by hand', async () => {
      const r = withOld(bare(was))
      const shown = await r.verb('new', 'alpha', '--lane', now, '--phase', 'main', '--classes', 'output,unit', '--proof', 'test -f app.txt')
      expect(shown.code).toBe(1)
      expect(r.read()).toBe(bare(was))
      expect((await zstackCli(r, next(shown))).code).toBe(0)
      r.git('add', PLAN)
      expect(await r.guard()).toEqual(ACCEPTED)
      r.put(PLAN, planText(['lane: ' + now], bare(was)))
      const result = await r.guard()
      expect(result.code).toBe(1)
      expect(result.err).toStartWith('refused: alpha lane: ')
    })
  }
  test('reads a header migrate cannot read', async () => {
    const plain = bare('high-risk')
    const loose = [plain.replaceAll('\n', '\r\n'), '\xef\xbb\xbf' + plain, plain.replace('lane:', 'Lane :'), plain.replace('lane:', '  lane:'), plain.replace('\n---\n#', '\n#'), '\n' + plain, plain.replace('lane:', 'lane: tiny\nlane:'), plain.replace('high-risk', 'high-risk\nlane: tiny'), plain.replace('lane: ', 'lane:\xc2\xa0'), plain.replace('high-risk', '\xe9\xab\x98'), plain.replace('high-risk', '"high-risk"'), plain.replace('status', '# note\n## note\nstatus'), '\xef\xbb\xbf' + plain.replace('status', '# note\nstatus'), plain.replace('status', '# note\nstatus').replace('\n---\n#', '\n#'), plain.replace('lane', '"lane"')]
    for (const text of loose) {
      const r = withOld()
      writeFileSync(join(r.dir, PLAN), text, 'latin1')
      r.commit()
      expect(next(await r.verb('migrate'))).toBe('zstack-cli plan new alpha --lane high-risk')
      expect((await r.verb('new', 'alpha', '--lane', 'normal')).code).toBe(1)
    }
    const said = '- outcome: x\n- lane: high-risk is for payments'
    for (const text of ['# alpha\n\n## Goal\n' + said + '\n', bare('normal # as agreed').replace('- outcome: x', said).replace('status', '# lane: tiny|normal|high-risk\nstatus'), ...['', '\n'].map((first) => first + bare('normal').replace('# alpha\n', '# alpha\n- lane: high-risk is for payments\n\n---\n')), bare('normal\xc2\xa0'), bare(''), bare('**normal**.'), bare('normal').replace('lane:', '**Lane:**')]) {
      const r = withOld()
      writeFileSync(join(r.dir, PLAN), text, 'latin1')
      r.commit()
      expect(next(await r.verb('migrate'))).toBe('zstack-cli plan new alpha --lane normal')
      expect((await r.verb('new', 'alpha', '--lane', 'normal')).code).toBe(0)
      r.git('add', PLAN)
      expect(await r.guard()).toEqual(ACCEPTED)
    }
  })
  test('migrate offers only the lanes the guard accepts', async () => {
    const r = withOld(old().replace('lane: normal', 'lane: standard'))
    expect((await r.verb('migrate')).err).toContain('needs lane: high-risk;')
    r.put(PLAN, old().replace('lane: normal\n', ''))
    expect((await r.verb('migrate')).err).toContain('needs lane: tiny|normal|high-risk;')
  })
  test('refuses to lower the draft of an old plan in a later commit', async () => {
    const r = withOld(bare('high-risk'))
    await r.verb('new', 'alpha', '--lane', 'high-risk')
    r.commit()
    const draft = r.read()
    const phase = ['--phase', 'main', '--classes', 'output,unit,integration', '--proof', 'test -f app.txt']
    const lowered = await r.verb('new', 'alpha', '--lane', 'normal', ...phase)
    expect(lowered.err).toStartWith('refused: --lane: ')
    expect((await zstackCli(r, next(lowered))).code).toBe(0)
    r.put(PLAN, draft.replace('lane: high-risk', 'lane: normal'))
    const result = await r.guard()
    expect(result.err).toStartWith('refused: alpha lane: ')
    expect(next(result)).toBe('git stash push -u -- ' + PLAN)
    r.put(PLAN, draft)
    expect((await r.verb('new', 'alpha', '--lane', 'high-risk', ...phase)).code).toBe(0)
    r.git('add', PLAN)
    expect(await r.guard()).toMatchObject({ code: 0 })
  })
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
    expect(next(refused)).toBe('zstack-cli plan migrate --plan alpha')
    r.put(PLAN, old())
    expect((await zstackCli(r, next(refused))).code).toBe(0)
    r.git('add', PLAN)
    expect(await r.guard()).toEqual(ACCEPTED)
  })
})

describe('the printed steps lead out of a refusal', () => {
  const closed = (): string => old('`test -f app.txt`', 'APPROVED').replace('status: active', 'status: completed')
  /** Runs the steps of a refusal as printed, and those of a verb that refuses on the way. */
  async function follow(r: Repo, refused: Result): Promise<void> {
    expect(refused.code).toBe(1)
    for (const step of next(refused).split(', then ')) {
      if (step.startsWith('zstack-cli ')) {
        const result = await zstackCli(r, step)
        if (result.code !== 0) await follow(r, result)
      } else expect([step, Bun.spawnSync(step.split(' '), { cwd: r.dir }).exitCode]).toEqual([step, 0])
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
  const BETA = '.monows/plans/active/beta.md'
  const long = (lane: string): string => bare(lane).replace('## Log', Array.from({ length: 20 }, (_, i) => '- fact ' + i).join('\n') + '\n\n## Log')
  const places: [string, string, string, boolean][] = [['in active/', PLAN, PLAN, false], ['in completed/', DONE, DONE, false], ['moved to completed/', PLAN, DONE, false], ['renamed', PLAN, BETA, false], ['reopened', DONE, PLAN, false], ['copied to completed/', PLAN, DONE, true]]
  for (const [name, from, to, copy] of places) {
    for (const [kind, phase] of [['no phase', null], ['a phase migrate cannot read', ''], ['a phase', '  - phase check: `test -f app.txt`\n']] as const) {
      test('a lower lane written by hand on a plan ' + name + ', with ' + kind, async () => {
        const was = phase === null ? long('high-risk') : long('high-risk').replace('## Log', '## Phases\n- phase_slug: `build`\n' + phase + '\n## Log')
        const migrated = phase === null ? planText(['lane: high-risk'], was) : phase === '' ? was : migrate(was)
        for (const range of [false, true]) {
          const r = withOld(was, from)
          const base = r.git('rev-parse', 'HEAD')
          const guard = (): Promise<Result> => (range ? r.guard('--range', base + '..HEAD', '--no-proofs') : r.guard())
          if (from !== to && !copy) r.git('rm', '-q', from)
          r.put(to, phase ? migrated.replace('lane: high-risk', 'lane: normal') : planText(['lane: normal'], was))
          if (range) r.commit()
          const refused = await guard()
          if (phase === '') {
            // migrate cannot read this plan before the owner fixes it, so only the undo runs here.
            expect(refused.err).toContain('a block was added over an old-shape plan')
            const [undo = '', fix] = refused.err.split(', fix the old plan by hand')
            expect(fix).toBe(from === PLAN ? ', then zstack-cli plan migrate --plan alpha\n' : undefined)
            await follow(r, { ...refused, err: fix === undefined ? undo : undo + '\n' })
          } else {
            expect(refused.err).toStartWith('refused: ' + (to === BETA ? 'beta' : 'alpha') + ' lane: ')
            await follow(r, refused)
          }
          if (range && r.git('status', '--porcelain') !== '') r.commit()
          expect(await guard()).toMatchObject({ code: 0, err: '' })
          expect(r.git('ls-files', '.monows/plans')).toBe(from)
          expect(r.read(from)).toBe(from === PLAN ? migrated : was)
        }
      })
    }
  }
  const ENTRY = /\n- [^\n]* — phase `build`[^]*$/
  const spoils: [string, (text: string) => string, string][] = [
    ['without its Validation entry', (text) => text.replace(ENTRY, '\n'), 'a migration keeps every old Validation'],
    ['with another base', (text) => text.replace(/^base: .*$/m, 'base: ' + SHA.replaceAll('a', 'b') + ' rc=0'), 'base: changed'],
    ['with a proof changed', (text) => text.replace(/^(p: .*)app.txt$/m, '$1README.md'), 'p build 1: line changed'],
    ['with a broken block', (text) => text.replace('lane: normal', 'lane: normal '), 'line 3'],
  ]
  for (const [name, from, to, copy] of places) {
    test('a migration ' + spoils.map(([how]) => how).join(' or ') + ', on a plan ' + name, async () => {
      const was = old('`test -f app.txt`', 'APPROVED')
      for (const [, spoil, rule] of spoils) {
        for (const range of [false, true]) {
          const r = withOld(was, from)
          const base = r.git('rev-parse', 'HEAD')
          const guard = (): Promise<Result> => (range ? r.guard('--range', base + '..HEAD', '--no-proofs') : r.guard('--staged'))
          if (from !== to && !copy) r.git('rm', '-q', from)
          expect(spoil(migrate(was))).not.toBe(migrate(was))
          r.put(to, spoil(migrate(was)))
          if (range) r.commit()
          const refused = await guard()
          expect(refused.err).toContain(rule)
          await follow(r, refused)
          if (range && r.git('status', '--porcelain') !== '') r.commit()
          expect((await guard()).err).toBe('')
          expect(r.git('ls-files', '.monows/plans')).toBe(from)
          expect(Buffer.from(r.read(from), 'latin1').toString()).toBe(from === PLAN ? migrate(was) : was)
        }
      }
    })
  }
  for (const [lane, how] of [['normal', 'moved'], ['high-risk', 'moved'], ['normal', 'copied'], ['high-risk', 'copied']] as const) {
    test('a ' + lane + ' plan migrated, gated and ' + how + ' to completed/ before it was closed', async () => {
      for (const [range, held] of [[false, false], [true, false], [false, true], [true, true]]) {
        const r = withOld(old('`test -f app.txt`').replace('lane: normal', 'lane: ' + lane))
        let base = r.git('rev-parse', 'HEAD')
        expect((await r.verb('migrate')).code).toBe(0)
        const [mode, judge, model] = lane === 'normal' ? ['gate', 'same-session', 'm'] : ['full', 'independent', 'opus']
        expect((await r.verb('gate', 'build', '--verdict', 'APPROVED', '--mode', mode, '--judge', judge, '--judge-model', model)).code).toBe(0)
        r.git('add', PLAN)
        if (held) base = r.commit()
        mkdirSync(join(r.dir, '.monows/plans/completed'), { recursive: true })
        if (how === 'moved') Bun.spawnSync(['git', 'mv', PLAN, DONE], { cwd: r.dir })
        else Bun.spawnSync(['cp', PLAN, DONE], { cwd: r.dir })
        r.git('add', '-A')
        if (how === 'moved') rmSync(join(r.dir, '.monows/plans/active'), { recursive: true, force: true })
        if (range) r.commit()
        const guard = (): Promise<Result> => (range ? r.guard('--range', base + '..HEAD', '--no-proofs') : r.guard('--staged'))
        const refused = await guard()
        const line = refused.err.split('\n').find((l) => l.startsWith('refused: alpha close: ')) ?? 'no close refusal: ' + refused.err
        await follow(r, { ...refused, err: line + '\n' })
        if (range) r.commit()
        expect(refused.err).not.toContain('git rm --cached')
        expect((await guard()).err).not.toContain('alpha close: ')
        expect(r.git('ls-files', '.monows/plans')).toBe(DONE)
        expect(r.read(DONE)).toMatch(/^close: /m)
      }
    })
  }
  test('a fixed old plan with a forged Validation entry, moved to completed/', async () => {
    for (const range of [false, true]) {
      const r = withOld(old('see the script'))
      const base = r.git('rev-parse', 'HEAD')
      r.git('rm', '-q', PLAN)
      const fixed = old('`test -f app.txt`')
      r.put(DONE, migrate(fixed + fixed.slice(fixed.indexOf('- 2026-01-01T00:00:00Z — phase')).replace('REQUEST_CHANGES', 'APPROVED')))
      if (range) r.commit()
      const refused = range ? await r.guard('--range', base + '..HEAD', '--no-proofs') : await r.guard()
      expect(refused.err).toContain('adds a Validation entry')
      const undo = refused.err.split(', then zstack-cli plan migrate')[0] + '\n'
      await follow(r, { ...refused, err: undo })
      expect(r.git('diff', '--cached', base)).toBe('')
    }
  })
  test('an old plan copied to completed/', async () => {
    const r = withOld(old('`test -f app.txt`'))
    r.put(DONE, old('`test -f app.txt`'))
    await follow(r, await r.guard())
    expect(await r.guard()).toEqual(ACCEPTED)
    expect(r.git('ls-files', '.monows/plans')).toBe(PLAN)
  })
  test('an old plan in both folders, added or already there', async () => {
    const text = old('`test -f app.txt`')
    const added = repo()
    const base = added.git('rev-parse', 'HEAD')
    added.put(PLAN, text)
    added.put(DONE, text)
    added.commit()
    const range = (): Promise<Result> => added.guard('--range', base + '..HEAD', '--no-proofs')
    const both = await range()
    const line = both.err.split('\n').find((l) => l.includes('git rm')) ?? ''
    await follow(added, { ...both, err: line + '\n' })
    added.commit()
    await follow(added, await range())
    added.commit()
    expect((await range()).code).toBe(0)
    const r = withOld(text)
    r.put(DONE, text)
    r.commit()
    r.put(DONE, text + '- more\n')
    expect(next(await r.guard())).toBe('git stash push -u -- ' + DONE)
  })
  test('an active old plan is sent to migrate', async () => {
    const r = repo()
    r.put(PLAN, old())
    expect(next(await r.guard())).toBe('zstack-cli plan migrate --plan alpha')
  })
})
