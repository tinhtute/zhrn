// R2: lock writes nothing without --confirm and the current hash.
import { afterAll, describe, expect, test } from 'bun:test'
import { removeTempDirs } from '../../helpers'
import { body, CHECK, expectRefusal, goal, GOAL, latin1, PLAN, planText, repo, wantHash, type Repo } from './contract-fixture'

afterAll(removeTempDirs)

const FLAGS = ['--until', 'live', '--decides', 'owner', '--accepts', 'client']
const REQUIREMENT = GOAL[3]!

function draft(lines: string[] = GOAL): Repo {
  const r = repo()
  r.put(PLAN, planText(['lane: normal'], body(lines)))
  return r
}
const lock = (r: Repo, hash: string | null, by = 'owner', flags = FLAGS) =>
  r.verb('lock', ...flags, '--by', by, ...(hash === null ? [] : ['--confirm', hash]))

describe('R2: draft, then lock', () => {
  test('new without a phase writes a draft', async () => {
    const r = repo()
    expect((await r.verb('new', 'alpha', '--lane', 'normal')).code).toBe(0)
    expect(r.read()).toBe(planText(['lane: normal'], '# alpha\n'))
  })

  test('without --confirm it prints the Goal and its hash, exits 1 and writes nothing', async () => {
    const r = draft()
    const before = r.read()
    const shown = await lock(r, null)
    expect(shown.code).toBe(1)
    for (const line of GOAL) expect(shown.out).toContain(line)
    expect(shown.out).toContain('\nproof R1: ' + CHECK + '\n')
    expect(shown.out).toContain(wantHash())
    expect(r.read()).toBe(before)
  })

  test('the proof lines name every command, byte for byte', async () => {
    const shown = await lock(draft(goal('  - R2: tìm được | acceptance: `grep đặt a` and `true`')), null)
    expect(shown.out).toContain('\nproof R1: ' + CHECK + '\nproof R2: grep đặt a\nproof R2: true\nhash: ')
  })

  for (const by of ['owner', 'agent']) {
    test('with the current hash it writes the contract and goal yes together, by ' + by, async () => {
      const lines = by === 'agent' ? goal('- assumptions: none') : GOAL
      const r = draft(lines)
      const hash = wantHash(lines)
      expect((await lock(r, hash, by)).code).toBe(0)
      const head = r.git('rev-parse', 'HEAD') // ASSUMED (gaps.md G7): a goal answer names HEAD
      expect(r.read()).toBe(planText(['lane: normal', 'until: live', 'roles: owner client', 'a: goal 1 yes ' + by + ' ' + head + ' ' + hash], body(lines)))
    })
  }

  test('a non-ASCII Goal locks on the hash of its file bytes and keeps them', async () => {
    const lines = goal('- note: đặt hàng — café')
    const r = draft(lines)
    expect((await lock(r, wantHash(lines))).code).toBe(0)
    expect(r.read()).toEndWith(latin1(body(lines)))
  })

  test('a hash shown before a Goal edit is refused after it', async () => {
    const r = draft()
    const old = wantHash()
    r.put(PLAN, planText(['lane: normal'], body(goal('- non-goals: refunds'))))
    const before = r.read()
    expectRefusal(await lock(r, old))
    expect(r.read()).toBe(before)
  })

  test('a hash for another until or other roles is refused', async () => {
    const r = draft()
    const before = r.read()
    expectRefusal(await lock(r, wantHash(GOAL, 'pr')))
    expectRefusal(await lock(r, wantHash(GOAL, 'live', 'client owner')))
    expect(r.read()).toBe(before)
  })

  // Each one is refused with the right hash too, so --confirm is no way round the check.
  const bad: [string, string[], string][] = [
    ['a leftover <...>', goal('- actors: <who uses it>'), 'owner'],
    ['a requirement with no backticked command', [...GOAL.slice(0, 3), REQUIREMENT.replaceAll('`', '')], 'owner'],
    ['one of two requirements with no backticked command', goal('  - R2: it is fast | acceptance: by eye | source: owner'), 'owner'],
    ['a requirement without an id', goal('  - it is fast | acceptance: `false` | source: owner'), 'owner'],
    ['--by agent without an assumptions: line', GOAL, 'agent'],
  ]
  for (const [name, lines, by] of bad) {
    test('refuses ' + name + ', with and without --confirm', async () => {
      const r = draft(lines)
      const before = r.read()
      for (const hash of [null, wantHash(lines)]) {
        expectRefusal(await lock(r, hash, by))
        expect(r.read()).toBe(before)
      }
    })
  }

  test('refuses a missing --until, and a role that is reserved for the agent', async () => {
    const r = draft()
    const before = r.read()
    expectRefusal(await lock(r, wantHash(), 'owner', FLAGS.slice(2)), 'until')
    // ASSUMED (gaps.md G12): agent can never be the deciding or accepting role.
    expectRefusal(await lock(r, wantHash(GOAL, 'live', 'agent client'), 'agent', ['--until', 'live', '--decides', 'agent', '--accepts', 'client']))
    expect(r.read()).toBe(before)
  })

  test('refuses a plan with no ## Goal and a plan that is locked already', async () => {
    const empty = repo()
    empty.put(PLAN, planText(['lane: normal'], '# alpha\n'))
    expectRefusal(await lock(empty, null))
    const r = draft()
    expect((await lock(r, wantHash())).code).toBe(0)
    const locked = r.read()
    expectRefusal(await lock(r, wantHash()))
    expect(r.read()).toBe(locked)
  })
})

describe('R2: after the lock', () => {
  async function locked(): Promise<Repo> {
    const r = draft()
    expect((await lock(r, wantHash())).code).toBe(0)
    return r
  }

  test('phases go in once, with a base; the contract and the body stay', async () => {
    const r = await locked()
    const phase = ['new', 'alpha', '--phase', 'build', '--classes', 'output,unit', '--proof', CHECK]
    expect((await r.verb(phase[0]!, ...phase.slice(1))).code).toBe(0)
    const head = r.git('rev-parse', 'HEAD')
    expect(r.read()).toBe(planText(['lane: normal', 'base: ' + head + ' rc=0', 'until: live', 'roles: owner client', 'phase: build', 'a: goal 1 yes owner ' + head + ' ' + wantHash(), 'p: build 1 output,unit\t' + CHECK]))
    const after = r.read()
    expectRefusal(await r.verb(phase[0]!, ...phase.slice(1)))
    expect(r.read()).toBe(after)
  })

  test('an edited Goal is confirmed again only with its own hash and by a role that may', async () => {
    const r = await locked()
    const lines = goal('- non-goals: refunds')
    r.put(PLAN, r.read().replace(body(), body(lines)))
    const before = r.read()
    expectRefusal(await r.verb('answer', 'goal', 'yes', '--by', 'owner', '--confirm', wantHash()))
    expectRefusal(await r.verb('answer', 'goal', 'yes', '--by', 'client', '--confirm', wantHash(lines)))
    expectRefusal(await r.verb('answer', 'goal', 'yes', '--by', 'agent', '--confirm', wantHash(lines))) // no assumptions: line
    expect(r.read()).toBe(before)
    expect((await r.verb('answer', 'goal', 'yes', '--by', 'owner', '--confirm', wantHash(lines))).code).toBe(0)
    expect(r.read()).toContain('\na: goal 2 yes owner ' + r.git('rev-parse', 'HEAD') + ' ' + wantHash(lines) + '\n---\n')
  })

  test('a draft or a locked plan without phases cannot close, and can be abandoned', async () => {
    for (const r of [draft(), await locked()]) {
      const before = r.read()
      expectRefusal(await r.verb('close'))
      expect(r.read()).toBe(before)
      expect((await r.verb('abandon', '--reason', 'the owner dropped it')).code).toBe(0)
    }
  })
})
