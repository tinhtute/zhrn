// R3: the guard refuses a contract that differs from the last confirmed hash.
// R4: every acceptance command stays in a current proof set.
// R5, R11: a live run closes only with its approvals and a checked live version.
import { afterAll, describe, expect, test } from 'bun:test'
import { removeTempDirs } from '../../helpers'
import { body, CHECK, goal, GOAL, latin1, pHash, PLAN, planText, repo, SHA, wantHash, withLine, type Repo, type Result } from './contract-fixture'

afterAll(removeTempDirs)

const yes = (seq: number, hash = wantHash(), answer = 'yes'): string => 'a: goal ' + seq + ' ' + answer + ' owner ' + SHA + ' ' + hash
const head = (until = 'live', roles = 'owner client'): string[] => ['lane: normal', 'until: ' + until, 'roles: ' + roles]
const LOCKED = [...head(), yes(1)]

/** Commits one plan text without the guard, stages another, and runs the guard on the step. */
async function step(before: string | null, after: string | Buffer): Promise<{ staged: Result; range: Result; r: Repo }> {
  const r = repo()
  const base = r.git('rev-parse', 'HEAD')
  if (before !== null) {
    r.put(PLAN, before)
    r.commit()
  }
  const from = before === null ? base : r.git('rev-parse', 'HEAD')
  r.put(PLAN, after)
  const staged = await r.guard('--staged')
  r.commit()
  return { staged, range: await r.guard('--range', from + '..HEAD', '--no-proofs'), r }
}
const PASSES = ['accepted', 'accepted']
const REFUSED = ['refused', 'refused']

/** What --staged and --range say of the step: 'accepted', 'refused' with a line that matches word, else the output. */
async function verdicts(before: string | null, after: string | Buffer, word = /./): Promise<string[]> {
  const { staged, range } = await step(before, after)
  return [staged, range].map(({ code, err }) => {
    if (code === 0 && err === '') return 'accepted'
    return code === 1 && err.startsWith('refused: ') && word.test(err) ? 'refused' : code + ' ' + err
  })
}

describe('R3: Goal, until and roles match the last confirmed hash', () => {
  const edited = goal('- non-goals: refunds')
  const draft = planText(['lane: normal'])

  test('accepts a draft, its lock, and a Goal edit in a draft', async () => {
    expect(await verdicts(null, draft)).toEqual(PASSES)
    expect(await verdicts(draft, planText(['lane: normal'], body(edited)))).toEqual(PASSES)
    expect(await verdicts(draft, planText(LOCKED))).toEqual(PASSES)
  })
  test('accepts a Goal edit that carries its own confirmation', async () => {
    expect(await verdicts(planText(LOCKED), planText([...LOCKED, yes(2, wantHash(edited))], body(edited)))).toEqual(PASSES)
  })
  test('accepts an edit outside the Goal', async () => {
    expect(await verdicts(planText(LOCKED), planText(LOCKED, body() + '\n## Notes\nx\n'))).toEqual(PASSES)
  })
  test('accepts a non-ASCII Goal hashed over the file bytes', async () => {
    const lines = goal('- note: đặt hàng — café')
    expect(await verdicts(null, planText([...head(), yes(1, wantHash(lines))], body(lines)))).toEqual(PASSES)
  })

  const cases: [string, string][] = [
    ['a Goal edit without a confirmation', planText(LOCKED, body(edited))],
    ['a changed until', planText([...head('merged'), yes(1)])],
    ['changed roles', planText([...head('live', 'owner boss'), yes(1)])],
    ['a confirmation that names another hash', planText([...LOCKED, yes(2, 'f'.repeat(12))], body(edited))],
    ['a last goal answer of no', planText([...LOCKED, yes(2, wantHash(), 'no')])],
  ]
  for (const [name, after] of cases) test('refuses ' + name, async () => expect(await verdicts(planText(LOCKED), after, /goal|contract/i)).toEqual(REFUSED))

  test('refuses a contract that is taken out, and an answer that is rewritten', async () => {
    expect(await verdicts(planText(LOCKED), draft, /contract|append-only/)).toEqual(REFUSED)
    expect(await verdicts(planText(LOCKED), planText([...head(), yes(1).replace(SHA, 'b'.repeat(40))]), /append-only/)).toEqual(REFUSED)
  })
  test('refuses a second answer with a gap in its seq', async () => {
    expect(await verdicts(planText(LOCKED), planText([...LOCKED, yes(3)]), /seq/)).toEqual(REFUSED)
  })
  test('refuses an edit between two bytes that UTF-8 decoding would make equal', async () => {
    const file = (byte: number): Buffer => Buffer.from(planText([...head(), yes(1, hash)], body(goal('- note: ' + String.fromCharCode(byte)))), 'latin1')
    const hash = wantHash(goal('- note: \xff'), 'live', 'owner client', 'latin1')
    const r = repo()
    r.put(PLAN, file(0xff))
    expect(await r.guard()).toMatchObject({ code: 0, err: '' })
    r.commit()
    r.put(PLAN, file(0xfe))
    expect((await r.guard()).code).toBe(1)
  })
})

describe('a: lines and header lines', () => {
  const a = (ask: string, seq: number, by: string, sha = SHA, answer = 'yes'): string => ['a:', ask, seq, answer, by, sha, wantHash()].join(' ')
  const BASE = 'base: ' + SHA + ' rc=0'
  const P1 = 'p: build 1 output,unit\t' + CHECK
  const run = (...more: string[]): string => planText(['lane: normal', BASE, 'until: live', 'roles: owner client', 'phase: build', yes(1), P1, ...more])

  test('accepts each ask from the role that may answer it', async () => expect(await verdicts(run(), run(a('deploy', 1, 'owner'), a('accept', 1, 'client'), a('live', 1, 'agent')))).toEqual(PASSES))
  for (const [ask, by] of [['deploy', 'agent'], ['deploy', 'client'], ['accept', 'agent'], ['accept', 'owner'], ['live', 'owner'], ['goal', 'client']] as const) {
    test('refuses ' + ask + ' answered by ' + by, async () => expect(await verdicts(run(), run(a(ask, ask === 'goal' ? 2 : 1, by)), new RegExp('refused: alpha a?.*' + ask + '.*' + by + '|refused: alpha goal: goal is answered by'))).toEqual(REFUSED))
  }
  test('refuses an answer whose commit id has another length than the base', async () => expect(await verdicts(run(), run(a('deploy', 1, 'owner', 'c'.repeat(64))), /object format/)).toEqual(REFUSED))

  test('a draft gains lane, base and phases once', async () => {
    expect(await verdicts(planText(['lane: normal']), planText(['lane: tiny']))).toEqual(PASSES)
    expect(await verdicts(planText(LOCKED), run())).toEqual(PASSES)
    expect(await verdicts(planText(LOCKED), run().replace('lane: normal', 'lane: tiny'), /alpha lane: changed/)).toEqual(REFUSED)
    expect(await verdicts(run(), run().replace(BASE, 'base: ' + SHA + ' rc=1'), /alpha base: changed/)).toEqual(REFUSED)
    expect(await verdicts(run(), run().replace(BASE + '\n', ''), /alpha base: changed/)).toEqual(REFUSED)
    expect(await verdicts(run(), run('p: ship 1 output,unit\ttrue').replace('phase: build', 'phase: build\nphase: ship'), /alpha phases: /)).toEqual(REFUSED)
    expect(await verdicts(run(), run().replace('until: live', 'until: pr'), /alpha contract: until or roles changed/)).toEqual(REFUSED)
  })
  test('refuses a contract on a plan that already has phases', async () => {
    const plain = planText(['lane: normal', BASE, 'phase: build', P1])
    expect(await verdicts(plain, run(), /alpha contract: until or roles changed/)).toEqual(REFUSED)
  })
  test('refuses a second ## Goal, which readers could take for the first', async () => expect(await verdicts(run(), run() + '\n## Goal\n- outcome: other\n', /two ## Goal/)).toEqual(REFUSED))
  test('refuses a merge result that drops an answer of a merge parent', async () => {
    const r = repo()
    r.put(PLAN, run())
    r.commit()
    r.git('checkout', '-q', '-b', 'side')
    r.put(PLAN, run(a('deploy', 1, 'owner')))
    const side = r.commit()
    r.git('checkout', '-q', 'master')
    r.put(PLAN, run(a('accept', 1, 'client')))
    const result = await r.guard('--staged', side)
    expect(result.code).toBe(1)
    expect(result.err).toContain('refused: alpha a deploy 1: line of a merge parent changed or removed')
    r.put(PLAN, run(a('accept', 1, 'client'), a('deploy', 1, 'owner')))
    expect(await r.guard('--staged', side)).toMatchObject({ code: 0, err: '' })
  })
  test('the base verb line with its arrow is found in a plan read as bytes', async () => {
    const log = (more: string): string => ['# alpha', '', '## Log', '- 2026-01-01T00:00:00Z — build — baseline: ' + SHA + ' rc=0', more, '## Validation', ''].join('\n')
    const before = planText(['lane: normal', 'phase: build', P1], log(''))
    const r = repo()
    r.put(PLAN, before)
    r.commit()
    expect((await r.verb('base', '--plan', 'alpha')).code).toBe(0)
    expect(r.read()).toContain(latin1('base: none → ' + SHA))
    r.git('add', PLAN)
    expect(await r.guard()).toMatchObject({ code: 0, err: '' })
    r.put(PLAN, planText(['lane: normal', BASE, 'phase: build', P1], log('')))
    expect((await r.guard()).err).toContain('refused: alpha base: changed')
  })
})

describe('R5: close', () => {
  const H = wantHash()
  const line = (ask: string, seq: number, answer: string, by: string, hash = H) => (sha: string): string => ['a:', ask, seq, answer, by, sha, hash].join(' ')
  const deploy = line('deploy', 1, 'yes', 'owner')
  const accept = line('accept', 1, 'yes', 'client')
  const live = line('live', 1, 'yes', 'agent')
  /** A gated run, committed. Returns the commit the approvals name. */
  function gated(until = 'live'): { r: Repo; seen: string } {
    const r = repo()
    const base = r.git('rev-parse', 'HEAD')
    r.put(PLAN, planText([
      'lane: normal', 'base: ' + base + ' rc=0', 'until: ' + until, 'roles: owner client', 'phase: build',
      'a: goal 1 yes owner ' + base + ' ' + wantHash(undefined, until),
      'p: build 1 output,unit\t' + CHECK,
      'v: build 1 APPROVED gate same-session m ' + base + ' ' + pHash('output,unit', CHECK),
    ]))
    return { r, seen: r.commit() }
  }
  const close = async (r: Repo, ...lines: string[]): Promise<Result> => {
    r.put(PLAN, withLine(r.read(), ...lines, 'close: ' + r.git('rev-parse', 'HEAD')))
    return r.guard()
  }

  test('accepts a live run with every answer, and a run until pr with none of the three', async () => {
    const { r, seen } = gated()
    expect(await close(r, deploy(seen), accept(seen), live(seen))).toMatchObject({ code: 0, err: '' })
    expect(await close(gated('pr').r)).toMatchObject({ code: 0, err: '' })
  })
  const missing: [string, ((sha: string) => string)[]][] = [
    ['no answer at all', []],
    ['no deploy yes', [accept, live]],
    ['no accept yes', [deploy, live]],
    ['no live yes', [deploy, accept]],
    ['a deploy no after the yes', [deploy, accept, live, line('deploy', 2, 'no', 'owner')]],
    ['an accept no after the yes', [deploy, accept, live, line('accept', 2, 'no', 'client')]],
    ['a live no after the yes', [deploy, accept, live, line('live', 2, 'no', 'agent')]],
    ['a deploy yes on an older Goal', [line('deploy', 1, 'yes', 'owner', 'f'.repeat(12)), accept, live]],
    ['an accept yes on an older Goal', [deploy, line('accept', 1, 'yes', 'client', 'f'.repeat(12)), live]],
    ['a live yes on an older Goal', [deploy, accept, line('live', 1, 'yes', 'agent', 'f'.repeat(12))]],
  ]
  for (const [name, lines] of missing) {
    test('refuses ' + name, async () => {
      const { r, seen } = gated()
      const result = await close(r, ...lines.map((l) => l(seen)))
      expect(result.code).toBe(1)
      expect(result.err).toMatch(/^refused: alpha close: .*(deploy|accept|live)/m)
    })
  }
  test('refuses a live commit that differs from the approved one outside the plan', async () => {
    const { r, seen } = gated()
    r.put('app.txt', 'v2\n')
    const later = r.commit()
    const result = await close(r, deploy(seen), accept(seen), live(later))
    expect(result.code).toBe(1)
    expect(result.err).toContain('refused: alpha close: 1 file(s) differ')
  })
  test('refuses when git does not have the approved commit', async () => {
    const { r, seen } = gated()
    const result = await close(r, deploy(SHA), accept(SHA), live(seen))
    expect(result.code).toBe(1)
    expect(result.err).toContain('refused: alpha close: git cannot compare')
  })
  test('refuses to close a plan with no phases, with a contract or without', async () => {
    for (const lines of [LOCKED, ['lane: normal']]) expect(await verdicts(planText(lines), planText([...lines, 'close: ' + SHA]), /alpha (phase|close): .*phase/)).toEqual(REFUSED)
  })
  test('an abandon needs no yes, but not a Goal changed on the way out', async () => {
    const no = [...LOCKED, yes(2, wantHash(), 'no'), 'abandon: ' + SHA + '\tnot wanted']
    expect(await verdicts(planText(LOCKED), planText(no))).toEqual(PASSES)
    expect(await verdicts(planText(LOCKED), planText(no, body(goal('- non-goals: refunds'))), /alpha goal: /)).toEqual(REFUSED)
  })
})

describe('R4: acceptance commands and proof sets', () => {
  const CHECK2 = 'grep -q v1 app.txt'
  const two = goal('  - R2: the first version is live | acceptance: ' + '`' + CHECK2 + '`' + ' | source: owner')
  const phased = (lines: string[], ...sets: string[]): string =>
    planText(['lane: normal', 'base: ' + SHA + ' rc=0', 'until: live', 'roles: owner client', 'phase: build', 'phase: ship', yes(1, wantHash(lines)), ...sets], body(lines))
  const p = (phase: string, seq: number, ...proofs: string[]): string => 'p: ' + phase + ' ' + seq + ' output,unit\t' + proofs.join('\t')
  const SPLIT = [p('build', 1, CHECK), p('ship', 1, CHECK2)]

  test('accepts phases added to a locked plan, with the commands spread over phases', async () => {
    const locked = planText([...head(), yes(1, wantHash(two))], body(two))
    expect(await verdicts(locked, phased(two, ...SPLIT))).toEqual(PASSES)
  })
  test('accepts an amend that keeps the command, and one that moves it to another phase', async () => {
    expect(await verdicts(phased(two, ...SPLIT), phased(two, ...SPLIT, p('build', 2, 'true', CHECK)))).toEqual(PASSES)
    expect(await verdicts(phased(two, ...SPLIT), phased(two, ...SPLIT, p('ship', 2, CHECK2, CHECK), p('build', 2, 'true')))).toEqual(PASSES)
  })
  test('a locked plan without phases owes no proof set yet', async () => expect(await verdicts(null, planText(LOCKED))).toEqual(PASSES))

  test('refuses an amend that drops a command, though the old set still names it', async () => {
    expect(await verdicts(phased(two, ...SPLIT), phased(two, ...SPLIT, p('build', 2, 'true')), /acceptance|R1/)).toEqual(REFUSED)
  })
  test('refuses phases that never had one of the commands', async () => {
    expect(await verdicts(planText([...head(), yes(1, wantHash(two))], body(two)), phased(two, p('build', 1, CHECK), p('ship', 1, 'true')), /acceptance|R2/)).toEqual(REFUSED)
  })
  test('refuses a command that is only part of a longer proof', async () => {
    expect(await verdicts(null, phased(GOAL, p('build', 1, CHECK + ' || true'), p('ship', 1, 'true')), /acceptance|R1/)).toEqual(REFUSED)
  })
  test('refuses a confirmed Goal edit that adds a requirement no phase proves', async () => {
    const one = phased(GOAL, p('build', 1, CHECK), p('ship', 1, 'true'))
    const more = planText([...one.slice(one.indexOf('lane:'), one.indexOf('\n---\n')).split('\n'), yes(2, wantHash(two))], body(two))
    expect(await verdicts(one, more, /acceptance|R2/)).toEqual(REFUSED)
  })
})
