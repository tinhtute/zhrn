// A lower lane whose branch changes a high-risk path: gate and next ask for the judge the guard asks for.
import { describe, expect, test } from 'bun:test'
import { expectRefusal, pHash, PLAN, planText, repo, withLine, type Repo, type Result } from './contract-fixture'

const STRICT = '--mode full --judge independent'
const OWN = '--mode gate --judge same-session'

function plan(policy = '- High-risk paths: core/**\n', lane = 'normal'): Repo {
  const r = repo()
  r.put('AGENTS.md', policy)
  const base = r.commit('docs: policy')
  r.git('update-ref', 'refs/remotes/origin/master', 'HEAD')
  r.put(PLAN, planText(['lane: ' + lane, 'base: ' + base + ' rc=0', 'phase: build', 'p: build 1 output,unit\ttest -f app.txt']))
  r.commit('docs(plan): add alpha')
  return r
}
const gate = (r: Repo, judge = 'same-session'): Promise<Result> =>
  r.verb('gate', 'build', '--verdict', 'APPROVED', '--mode', 'gate', '--judge', judge, '--judge-model', 'opus')

/** next asks for an independent judge, and gate writes nothing; returns what gate says. */
async function raised(r: Repo): Promise<string> {
  expect((await r.verb('next')).out).toContain(STRICT)
  const before = r.read()
  const refused = await gate(r)
  expectRefusal(refused, '--judge')
  expect(r.read()).toBe(before)
  return refused.err
}

describe('a changed path raises the lane', () => {
  test('a committed high-risk path: next asks for an independent judge, gate refuses same-session', async () => {
    const r = plan()
    r.put('core/a', 'x\n')
    r.commit()
    expect(await raised(r)).toContain('high-risk for core/a;')
  })

  test('a staged path, a built-in path and a renamed-away path count too', async () => {
    const staged = plan()
    staged.put('core/a', 'x\n')
    expect(await raised(staged)).toContain('high-risk for core/a;')

    const builtIn = plan('')
    builtIn.put('package.json', '{}\n')
    builtIn.commit()
    expect(await raised(builtIn)).toContain('high-risk for package.json;')

    const moved = repo()
    moved.put('AGENTS.md', '- High-risk paths: core/**\n')
    moved.put('core/a', 'one\ntwo\nthree\n')
    const base = moved.commit()
    moved.git('update-ref', 'refs/remotes/origin/master', 'HEAD')
    moved.put(PLAN, planText(['lane: normal', 'base: ' + base + ' rc=0', 'phase: build', 'p: build 1 output,unit\ttest -f app.txt']))
    moved.git('mv', 'core/a', 'plain.txt')
    moved.commit()
    expect(await raised(moved)).toContain('high-risk for core/a;')
    // The guard reads the old name as well.
    const head = moved.git('rev-parse', 'HEAD')
    moved.put(PLAN, withLine(moved.read(), 'v: build 1 APPROVED gate same-session opus ' + head + ' ' + pHash('output,unit', 'test -f app.txt')))
    expect((await moved.guard('--staged')).err).toContain('R3')
  })

  test('a path git quotes and a long path: the guard reads both, the refusal stays one short line', async () => {
    const quoted = plan()
    quoted.put('core/é ü.txt', 'x\n')
    quoted.commit()
    expect(await raised(quoted)).toContain('high-risk for core/')
    const head = quoted.git('rev-parse', 'HEAD')
    quoted.put(PLAN, withLine(quoted.read(), 'v: build 1 APPROVED gate same-session opus ' + head + ' ' + pHash('output,unit', 'test -f app.txt')))
    expect((await quoted.guard('--staged')).err).toContain('R3')

    const long = plan()
    long.put('core/' + 'deep/'.repeat(30) + 'a.ts', 'x\n')
    long.commit()
    expect(await raised(long)).toContain('needs an independent judge')
  })

  test('an exemption only the default branch holds does not count, as for the guard', async () => {
    const r = plan()
    r.put('core/a', 'x\n')
    r.commit()
    r.git('checkout', '-q', '-b', 'other', 'origin/master')
    r.put('AGENTS.md', '- High-risk paths: core/**\n- Review-exempt paths: core/a\n')
    r.commit('docs: exempt')
    r.git('update-ref', 'refs/remotes/origin/master', 'HEAD')
    r.git('checkout', '-q', 'master')
    expect(await raised(r)).toContain('high-risk for core/a;')
    r.git('merge', '-q', '-m', 'chore: merge', 'other')
    expect((await gate(r)).code).toBe(0)
  })

  test('the verbs and the guard agree: the refused line is one the guard refuses, the accepted one it takes', async () => {
    const low = plan()
    low.put('src/a', 'x\n')
    low.commit()
    expect((await low.verb('next')).out).toContain(OWN)
    expect((await gate(low)).code).toBe(0)
    low.git('add', '-A')
    expect((await low.guard('--staged')).code).toBe(0)

    // The path arrives after the verdict was written: the guard refuses the line the verb refuses now.
    low.put('core/a', 'x\n')
    expect((await low.guard('--staged')).err).toContain('R3')
    expectRefusal(await gate(low), '--judge')
  })

  test('an exempt path, an independent judge and no default branch are not refused', async () => {
    const exempt = plan('- High-risk paths: core/**\n- Review-exempt paths: core/a\n')
    exempt.put('core/a', 'x\n')
    exempt.commit()
    expect((await exempt.verb('next')).out).toContain(OWN)
    expect((await gate(exempt)).code).toBe(0)

    const independent = plan()
    independent.put('core/a', 'x\n')
    independent.commit()
    expect((await gate(independent, 'independent')).code).toBe(0)

    const none = plan()
    none.put('core/a', 'x\n')
    none.commit()
    none.git('update-ref', '-d', 'refs/remotes/origin/master')
    expect((await none.verb('next')).out).toContain(OWN)
    expect((await gate(none)).code).toBe(0)
  })
})
