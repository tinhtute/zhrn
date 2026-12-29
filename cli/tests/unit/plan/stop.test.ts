// R5: a live run closes only on the owner's deploy yes, the client's accept yes and a check of the live version.
// R11: the commit that is deployed, checked and closed on is the approved one, apart from this plan's own file.
import { afterAll, describe, expect, test } from 'bun:test'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { runVerb } from '../../../src/plan/verbs'
import { removeTempDirs, tempDir } from '../../helpers'
import { body, CHECK, expectRefusal, gated, goal, GOAL, PLAN, planText, repo, SHA, wantHash, withLine, type Repo, type Result } from './contract-fixture'

afterAll(removeTempDirs)

const H = wantHash()
const answer = (r: Repo, ask: string, said: string, by: string, sha: string): Promise<Result> => r.verb('answer', ask, said, '--by', by, '--sha', sha)
/** answer live: the running version is sha unless version says otherwise. */
const live = (r: Repo, sha: string, check = CHECK, version = 'echo ' + sha): Promise<Result> => r.verb('answer', 'live', '--sha', sha, '--version-cmd', version, '--', check)
const mayDeploy = (r: Repo, sha: string, ...more: string[]): Promise<Result> => r.verb('may-deploy', '--sha', sha, ...more)
const answers = (r: Repo): string[] => r.read().split('\n').filter((line) => /^a: (?!goal)/.test(line))
/** An answer line as a hand edit writes it: no verb looked at it. */
const byHand = (r: Repo, ...lines: string[]): void => writeFileSync(join(r.dir, PLAN), withLine(r.read(), ...lines), 'latin1')
const OK = { code: 0, out: '', err: '' }

/** gated(), with deploy and accept answered yes on sha (default: the gated commit). */
async function approved(sha?: string): Promise<{ r: Repo; seen: string }> {
  const { r, seen } = gated()
  expect(await answer(r, 'deploy', 'yes', 'owner', sha ?? seen)).toEqual(OK)
  expect(await answer(r, 'accept', 'yes', 'client', sha ?? seen)).toEqual(OK)
  return { r, seen }
}
/** The refusal of a call that must be refused and must leave the plan as it was. */
async function refused(r: Repo, call: () => Promise<Result>): Promise<string> {
  const before = r.read()
  const result = await call()
  expectRefusal(result)
  expect(r.read()).toBe(before)
  return result.err
}
/** Changes a file outside the plan and commits it. */
function change(r: Repo, path = 'app.txt', text = 'v2\n'): string {
  r.put(path, text)
  return r.commit()
}

describe('R5: who answers', () => {
  test('deploy takes the first role, accept the second, each with one line on the commit it names', async () => {
    const { r, seen } = gated()
    expect(await answer(r, 'deploy', 'no', 'owner', seen)).toEqual(OK)
    expect(await answer(r, 'deploy', 'yes', 'owner', seen)).toEqual(OK)
    expect(await answer(r, 'accept', 'yes', 'client', seen)).toEqual(OK)
    expect(answers(r)).toEqual(['a: deploy 1 no owner ' + seen + ' ' + H, 'a: deploy 2 yes owner ' + seen + ' ' + H, 'a: accept 1 yes client ' + seen + ' ' + H])
    r.git('add', PLAN)
    expect(await r.guard()).toEqual(OK)
  })
  for (const [ask, by, who] of [['deploy', 'agent', 'owner'], ['deploy', 'client', 'owner'], ['accept', 'agent', 'client'], ['accept', 'owner', 'client']] as const) {
    test('refuses ' + ask + ' answered by ' + by, async () => {
      const { r, seen } = gated()
      for (const said of ['yes', 'no']) expect(await refused(r, () => answer(r, ask, said, by, seen))).toMatch(ask + ' is answered by ' + who + ', not ' + by)
      expect(answers(r)).toEqual([])
    })
  }
  test('refuses an answer about a commit git does not have, and about an object that is no commit', async () => {
    const { r } = gated()
    for (const sha of [SHA, r.git('rev-parse', 'HEAD^{tree}')]) expect(await refused(r, () => answer(r, 'deploy', 'yes', 'owner', sha))).toMatch('git cannot resolve')
    expect((await answer(r, 'deploy', 'yes', 'owner', 'HEAD')).code).toBe(2)
  })
  test('below until live nobody is asked to deploy, and the plan closes without it', async () => {
    const { r, seen } = gated('merged')
    expect(await refused(r, () => answer(r, 'deploy', 'yes', 'owner', seen))).toMatch('until merged has no deploy answer')
    expect(await refused(r, () => mayDeploy(r, seen))).toMatch('until merged has no deploy answer')
    expect(await refused(r, () => live(r, seen))).toMatch('until merged has no deploy answer')
    expect(await r.verb('close')).toEqual(OK)
  })
  test('a plan without a contract has nobody to ask, and an ended plan takes no answer', async () => {
    const { r, seen } = await approved()
    const text = r.read()
    writeFileSync(join(r.dir, PLAN), text.replace(/^(until|roles|a): .*\n/gm, ''))
    expect(await refused(r, () => answer(r, 'deploy', 'yes', 'owner', seen))).toMatch('no run contract')
    expect(await refused(r, () => mayDeploy(r, seen))).toMatch('no run contract')
    writeFileSync(join(r.dir, PLAN), withLine(text, 'abandon: ' + seen + '\tdropped'))
    for (const call of [() => answer(r, 'deploy', 'yes', 'owner', seen), () => mayDeploy(r, seen), () => live(r, seen)]) expect(await refused(r, call)).toMatch('plan abandoned')
  })
})

describe('R5: the live answer comes from the check', () => {
  test('a passing check on the running commit writes a yes by agent', async () => {
    const { r, seen } = await approved()
    expect(await live(r, seen, 'test "$(git rev-parse --show-toplevel)" = "$PWD" && test "--plan" != alpha')).toEqual(OK)
    expect(answers(r).at(-1)).toBe('a: live 1 yes agent ' + seen + ' ' + H)
  })
  test('a failing check writes a no and exits 1', async () => {
    const { r, seen } = await approved()
    const result = await live(r, seen, 'exit 7')
    expectRefusal(result, 'the check exited 7, no is recorded')
    expect(answers(r).at(-1)).toBe('a: live 1 no agent ' + seen + ' ' + H)
    expectRefusal(await r.verb('close'), 'the last live answer is not a yes')
  })
  test('no words write the answer without a check', async () => {
    const { r, seen } = await approved()
    const before = r.read()
    const sha = ['--sha', seen, '--version-cmd', 'echo ' + seen]
    for (const args of [['live', 'yes', '--by', 'agent', '--sha', seen], ['live', 'yes', ...sha, '--', 'true'], ['live', ...sha], ['live', ...sha, '--'], ['live', ...sha, '--', ' '], ['live', ...sha, '--', 'test', '-f']]) {
      expect((await r.verb('answer', ...args)).code).toBe(2)
    }
    expect(r.read()).toBe(before)
  })
  test('another running version, or one that cannot be told, stops before the check', async () => {
    const { r, seen } = await approved()
    const ran = 'touch ran'
    expect(await refused(r, () => live(r, seen, ran, 'echo ' + SHA))).toMatch(/it prints a{10,}/)
    expect(await refused(r, () => live(r, seen, ran, 'true'))).toMatch('it prints nothing')
    expect(await refused(r, () => live(r, seen, ran, 'exit 3'))).toMatch('it exited 3, so the running commit is unknown')
    expect(existsSync(join(r.dir, 'ran'))).toBe(false)
  })
  test('nothing is checked before both yes answers on the Goal as it is now', async () => {
    const { r, seen } = gated()
    const ran = 'touch ran'
    expect(await refused(r, () => live(r, seen, ran))).toMatch('no current yes to deploy')
    await answer(r, 'deploy', 'yes', 'owner', seen)
    expect(await refused(r, () => live(r, seen, ran))).toMatch('no current yes to accept')
    await answer(r, 'accept', 'yes', 'client', seen)
    writeFileSync(join(r.dir, PLAN), r.read().replace(body(), body(goal('- non-goals: refunds'))))
    expect(await refused(r, () => live(r, seen, ran))).toMatch('no current yes to goal')
    expect(existsSync(join(r.dir, 'ran'))).toBe(false)
  })
  test('a recheck holds a no while it runs, so a crash leaves no yes behind', async () => {
    const { r, seen } = await approved()
    await live(r, seen)
    expect(await live(r, seen, "grep -q '^a: live 2 no agent' " + PLAN)).toEqual(OK)
    expect(answers(r).slice(2).map((line) => line.slice(0, 13))).toEqual(['a: live 1 yes', 'a: live 2 no ', 'a: live 3 yes'])
  })
  test('an approval withdrawn while the check runs: a pass writes no yes, a failure still writes its no', async () => {
    for (const [end, last] of [['true', 'a: deploy 2 no'], ['false', 'a: live 1 no']] as const) {
      const { r, seen } = await approved()
      const no = 'a: deploy 2 no owner ' + seen + ' ' + H
      const result = await live(r, seen, "sed -i.bak 's/^\\(a: accept 1 .*\\)$/\\1\\n" + no + "/' " + PLAN + ' && ' + end)
      expectRefusal(result, end === 'true' ? 'no current yes to deploy' : 'the check exited 1')
      expect(answers(r).at(-1)).toStartWith(last)
    }
  })
  test('a check that is not installed is a no, with an environment line in the Log', async () => {
    const { r, seen } = await approved()
    expectRefusal(await live(r, seen, './no-such-check'), 'the check exited 127')
    expect(answers(r).at(-1)).toStartWith('a: live 1 no agent ')
    expect(Buffer.from(r.read(), 'latin1').toString()).toMatch(/\n## Log\n- \S+Z — plan — blocked — environment: the live check exited 127, [^\n]+\n/)
  })
})

describe('may-deploy: every exit code', () => {
  test('0 on the approved commit, 4 when it already runs; it writes nothing', async () => {
    const { r, seen } = await approved()
    const before = r.read()
    expect(await mayDeploy(r, seen)).toEqual(OK)
    expect(await mayDeploy(r, seen, '--version-cmd', 'echo ' + SHA)).toEqual(OK)
    const running = await mayDeploy(r, seen, '--version-cmd', 'echo ' + seen)
    expect(running).toMatchObject({ code: 4, err: '' })
    expect(running.out).toStartWith(seen.slice(0, 7) + ' already running; next: zstack-cli plan answer live ')
    expect(r.read()).toBe(before)
  })
  test('1 while an answer is missing, taken back or older than the Goal', async () => {
    const { r, seen } = gated()
    expect(await refused(r, () => mayDeploy(r, seen))).toMatch('no current yes to deploy')
    await answer(r, 'deploy', 'yes', 'owner', seen)
    expect(await refused(r, () => mayDeploy(r, seen))).toMatch('no current yes to accept')
    await answer(r, 'accept', 'yes', 'client', seen)
    expect((await mayDeploy(r, seen)).code).toBe(0)
    await answer(r, 'deploy', 'no', 'owner', seen)
    expect(await refused(r, () => mayDeploy(r, seen))).toMatch('no current yes to deploy')
    await answer(r, 'deploy', 'yes', 'owner', seen)
    const lines = goal('- non-goals: refunds')
    writeFileSync(join(r.dir, PLAN), r.read().replace(body(), body(lines)))
    expect(await refused(r, () => mayDeploy(r, seen))).toMatch('no current yes to goal')
    expect(await r.verb('answer', 'goal', 'yes', '--by', 'owner', '--confirm', wantHash(lines))).toEqual(OK)
    expect(await refused(r, () => mayDeploy(r, seen))).toMatch('no current yes to deploy')
  })
  test('1 on a yes typed under a role that may not give it', async () => {
    const { r, seen } = gated()
    byHand(r, 'a: deploy 1 yes agent ' + seen + ' ' + H, 'a: accept 1 yes client ' + seen + ' ' + H)
    expect(await refused(r, () => mayDeploy(r, seen))).toMatch('no current yes to deploy')
  })
  test('1 while a live no stands, until the owner says yes to a deploy again', async () => {
    const { r, seen } = await approved()
    await live(r, seen, 'false')
    expect(await refused(r, () => mayDeploy(r, seen))).toMatch('the check of ' + seen.slice(0, 7) + ' said no')
    await answer(r, 'accept', 'yes', 'client', seen)
    expect(await refused(r, () => mayDeploy(r, seen))).toMatch('said no')
    await answer(r, 'deploy', 'yes', 'owner', seen)
    expect(await mayDeploy(r, seen)).toEqual(OK)
  })
  test('--onto: 0 when the commit holds the ref, 1 when it does not or git has no such ref', async () => {
    const { r, seen } = await approved()
    expect(await mayDeploy(r, seen, '--onto', 'origin/master')).toEqual(OK)
    r.git('stash', '-q')
    r.git('checkout', '-q', '-b', 'other', 'origin/master')
    change(r, 'other.txt')
    r.git('checkout', '-q', 'master')
    r.git('stash', 'pop', '-q')
    expect(await refused(r, () => mayDeploy(r, seen, '--onto', 'other'))).toMatch(/other is not in .*; next: git merge other\n/)
    expect(await refused(r, () => mayDeploy(r, seen, '--onto', 'gone'))).toMatch('refused: --onto: git cannot resolve gone')
  })
  test('1 when the version command fails: nobody knows what runs', async () => {
    const { r, seen } = await approved()
    expect(await refused(r, () => mayDeploy(r, seen, '--version-cmd', 'exit 9'))).toMatch('it exited 9')
  })
  test('2 on usage, 3 outside a repository', async () => {
    const { r, seen } = await approved()
    for (const args of [[], ['--sha', seen.slice(0, 7)], ['--sha', 'HEAD'], ['now', '--sha', seen], ['--sha', seen, '--onto']]) expect((await r.verb('may-deploy', ...args)).code).toBe(2)
    const outside = { cwd: tempDir('zstack-cli-outside-'), env: {}, stdout: () => {}, stderr: () => {} }
    expect(await runVerb('may-deploy', ['--sha', seen], outside)).toBe(3)
  })
})

describe('R11: only this plan may differ from the approved commit', () => {
  test('a commit that changed only this plan is still the approved one', async () => {
    const { r } = await approved()
    const later = r.commit()
    expect(await mayDeploy(r, later)).toEqual(OK)
    expect(await live(r, later)).toEqual(OK)
    expect(await r.verb('close')).toEqual(OK)
  })
  const changes: [string, (r: Repo) => string, string][] = [
    ['a file', (r) => change(r), 'app.txt'],
    ['a new file', (r) => change(r, 'new.txt'), 'new.txt'],
    ['another plan', (r) => change(r, '.monows/plans/completed/beta.md', 'x\n'), '.monows/plans/completed/beta.md'],
    ['the name of a file', (r) => (r.git('mv', 'app.txt', 'moved.txt'), r.commit()), 'app.txt, moved.txt'],
    ['the mode of a file', (r) => (r.git('update-index', '--chmod=+x', 'app.txt'), r.git('commit', '-q', '-m', 'chore: mode'), r.git('rev-parse', 'HEAD')), 'app.txt'],
  ]
  for (const [name, make, path] of changes) {
    test('a commit that changed ' + name + ' is refused by may-deploy and by the live check', async () => {
      const { r } = await approved()
      r.git('config', 'diff.renames', 'copies')
      const later = make(r)
      expect(await refused(r, () => mayDeploy(r, later))).toMatch('changed after the approval: ' + path)
      expect(await refused(r, () => live(r, later, 'touch ran'))).toMatch('changed after the approval: ' + path)
      expect(existsSync(join(r.dir, 'ran'))).toBe(false)
    })
  }
  test('a commit that moved a submodule is refused, also where .gitmodules says to ignore it', async () => {
    const { r, seen } = gated()
    r.put('.gitmodules', '[submodule "sub"]\n\tpath = sub\n\turl = ./sub\n\tignore = all\n')
    r.git('update-index', '--add', '--cacheinfo', '160000,' + seen + ',sub')
    r.git('commit', '-q', '-m', 'chore: submodule')
    const pinned = r.git('rev-parse', 'HEAD')
    await answer(r, 'deploy', 'yes', 'owner', pinned)
    await answer(r, 'accept', 'yes', 'client', pinned)
    r.git('update-index', '--cacheinfo', '160000,' + pinned + ',sub')
    r.git('commit', '-q', '-m', 'chore: move it')
    const moved = r.git('rev-parse', 'HEAD')
    expect(await refused(r, () => mayDeploy(r, moved))).toMatch('changed after the approval: sub')
  })
  test('deploy and accept on two commits that differ approve neither', async () => {
    const { r, seen } = gated()
    const later = change(r)
    await answer(r, 'deploy', 'yes', 'owner', seen)
    await answer(r, 'accept', 'yes', 'client', later)
    for (const sha of [seen, later]) expect(await refused(r, () => mayDeploy(r, sha))).toMatch('changed after the approval: app.txt')
  })
  test('a commit git cannot resolve is refused, the asked one and an approved one', async () => {
    const { r, seen } = await approved()
    for (const sha of [SHA, r.git('rev-parse', seen + '^{tree}')]) {
      expect(await refused(r, () => mayDeploy(r, sha))).toMatch('git cannot resolve')
      expect(await refused(r, () => live(r, sha))).toMatch('git cannot resolve')
    }
    const lost = gated()
    byHand(lost.r, 'a: deploy 1 yes owner ' + SHA + ' ' + H, 'a: accept 1 yes client ' + lost.seen + ' ' + H)
    expect(await refused(lost.r, () => mayDeploy(lost.r, lost.seen))).toMatch('git cannot resolve')
  })
})

describe('R5: close', () => {
  for (const [name, ask, by] of [['deploy', 'deploy', 'owner'], ['accept', 'accept', 'client']] as const) {
    test('is refused without the ' + name + ' yes, and after its no', async () => {
      const { r, seen } = gated()
      const other = ask === 'deploy' ? ['accept', 'client'] as const : ['deploy', 'owner'] as const
      await answer(r, other[0], 'yes', other[1], seen)
      expect(await refused(r, () => r.verb('close'))).toMatch('the last ' + ask + ' answer is not a yes')
      await answer(r, ask, 'yes', by, seen)
      await live(r, seen)
      await answer(r, ask, 'no', by, seen)
      expect(await refused(r, () => r.verb('close'))).toMatch('the last ' + ask + ' answer is not a yes')
    })
  }
  test('is refused before the live check', async () => {
    const { r } = await approved()
    expect(await refused(r, () => r.verb('close'))).toMatch('the last live answer is not a yes')
  })
  test('is refused on a live line about another commit, or one git does not have', async () => {
    const { r } = await approved()
    const later = change(r)
    const text = r.read()
    for (const [sha, why] of [[later, '1 file(s) differ'], [SHA, 'git cannot compare']] as const) {
      writeFileSync(join(r.dir, PLAN), withLine(text, 'a: live 1 yes agent ' + sha + ' ' + H))
      expect(await refused(r, () => r.verb('close'))).toMatch(why)
    }
  })
  test('looks at the commit on the live line, not at HEAD, which others moved on', async () => {
    const { r, seen } = await approved()
    await live(r, seen)
    const head = change(r)
    expect(await r.verb('close')).toEqual(OK)
    expect(r.read()).toContain('\nclose: ' + head + '\n---\n')
    r.git('add', PLAN)
    expect(await r.guard()).toEqual(OK)
  })
})

describe('one run from draft to closed, every step committed past the guard', () => {
  test('next names each step in 40 tokens', async () => {
    const r = repo()
    mkdirSync(join(r.dir, '.monows/plans/active'), { recursive: true })
    const role = { decides: 'o'.repeat(32), accepts: 'c'.repeat(32) }
    const hash = wantHash(GOAL, 'live', role.decides + ' ' + role.accepts)
    const said: string[] = []
    const step = async (...call: [string, ...string[]][]): Promise<string> => {
      for (const [verb, ...args] of call) expect(await r.verb(verb, ...args)).toMatchObject({ code: 0, err: '' })
      r.git('add', '-A')
      expect(await r.guard()).toMatchObject({ code: 0, err: '' })
      const next = await r.verb('next')
      expect(next).toMatchObject({ code: 0, err: '' })
      expect(Buffer.byteLength(next.out)).toBeLessThanOrEqual(160)
      said.push(next.out.split(';')[0] as string)
      return r.commit()
    }
    await step(['new', 'alpha', '--lane', 'normal'])
    writeFileSync(join(r.dir, PLAN), planText(['lane: normal']))
    await step(['lock', '--until', 'live', '--decides', role.decides, '--accepts', role.accepts, '--by', role.decides, '--confirm', hash])
    await step(['new', 'alpha', '--phase', 'build', '--classes', 'output,unit', '--proof', CHECK])
    const seen = await step(['gate', 'build', '--verdict', 'APPROVED', '--mode', 'gate', '--judge', 'same-session', '--judge-model', 'm'])
    await step(['answer', 'deploy', 'yes', '--by', role.decides, '--sha', seen])
    const merge = await step(['answer', 'accept', 'yes', '--by', role.accepts, '--sha', seen])
    const checked = await step(['may-deploy', '--sha', merge], ['answer', 'live', '--sha', merge, '--version-cmd', 'echo ' + merge, '--', CHECK])
    await step(['close'])
    expect(said).toEqual(['draft', 'locked', 'build open', 'waiting for deploy and accept', 'waiting for deploy and accept', 'waiting for live', 'all phases done', 'closed ' + checked.slice(0, 7)])
  })
  test('next asks for the Goal again after an edit, and for a new deploy yes after a live no', async () => {
    const { r, seen } = await approved()
    await live(r, seen, 'false')
    expect((await r.verb('next')).out).toBe('live no; next: zstack-cli plan answer deploy <yes|no> --by owner --sha <sha>\n')
    writeFileSync(join(r.dir, PLAN), r.read().replace(body(), body(goal('- non-goals: refunds'))))
    expect((await r.verb('next')).out).toBe('goal not confirmed; next: zstack-cli plan answer goal <yes|no> --by owner\n')
  })
})
