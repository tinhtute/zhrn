// One deploy yes covers one deploy, of a judged plan, and one live check that passes without a retry.
// Each describe is a gap that let a run go further than its answers. All of them were red before the fix; the last test only holds a door shut.
import { afterAll, describe, expect, test } from 'bun:test'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { removeTempDirs } from '../../helpers'
import { CHECK, expectRefusal, gated, PLAN, REFUSAL, SHA, wantHash, type Repo, type Result } from './contract-fixture'

afterAll(removeTempDirs)

const H = wantHash()
const OK = { code: 0, out: '', err: '' }
const OLD = SHA
const answer = (r: Repo, ask: 'deploy' | 'accept', sha: string, said = 'yes'): Promise<Result> => r.verb('answer', ask, said, '--by', ask === 'deploy' ? 'owner' : 'client', '--sha', sha)
const live = (r: Repo, sha: string, check = CHECK, version = 'echo ' + sha): Promise<Result> => r.verb('answer', 'live', '--sha', sha, '--version-cmd', version, '--', check)
/** may-deploy while `runs` is the running version. */
const mayDeploy = (r: Repo, sha: string, runs = OLD, ...more: string[]): Promise<Result> => r.verb('may-deploy', '--sha', sha, '--version-cmd', 'echo ' + runs, ...more)
const start = (r: Repo, sha: string, runs = OLD): Promise<Result> => mayDeploy(r, sha, runs, '--start')
/** A shell command that puts a line under the accept yes, as another process does between a read and a write. */
const insert = (line: string): string => "sed -i.bak 's/^\\(a: accept 1 .*\\)$/\\1\\n" + line + "/' " + PLAN
const answers = (r: Repo): string[] => r.read().split('\n').filter((line) => /^a: (?!goal)/.test(line))
const next = async (r: Repo): Promise<string> => (await r.verb('next')).out

async function approved(): Promise<{ r: Repo; seen: string }> {
  const { r, seen } = gated()
  expect(await answer(r, 'deploy', seen)).toEqual(OK)
  expect(await answer(r, 'accept', seen)).toEqual(OK)
  return { r, seen }
}
/** A refusal that leaves the plan as it was. */
async function refused(r: Repo, call: () => Promise<Result>, why: string): Promise<void> {
  const before = r.read()
  expectRefusal(await call(), why)
  expect(r.read()).toBe(before)
}

describe('redeploy-unchecked: a second deploy needs its own yes and its own check', () => {
  test('after a live yes nothing is deployed again on the same yes', async () => {
    const { r, seen } = await approved()
    expect(await live(r, seen)).toEqual(OK)
    await refused(r, () => mayDeploy(r, seen), 'was checked live on the last deploy yes')
    await refused(r, () => r.verb('may-deploy', '--sha', seen), 'was checked live on the last deploy yes')
    // What runs already can be checked again, not deployed again.
    expect((await mayDeploy(r, seen, seen)).code).toBe(4)
    expect(await live(r, seen)).toEqual(OK)
    expect(await r.verb('close')).toEqual(OK)
  })
  test('after a new deploy yes the plan closes only on a new check, for the verb and for the guard', async () => {
    const { r, seen } = await approved()
    await live(r, seen)
    expect(await answer(r, 'deploy', seen)).toEqual(OK)
    expect(await next(r)).toStartWith('waiting for live; ')
    await refused(r, () => r.verb('close'), 'no live check after the last deploy yes')
    const open = r.read()
    writeFileSync(join(r.dir, PLAN), open.replace(/\n---\n/, '\nclose: ' + seen + '\n---\n'), 'latin1')
    r.git('add', PLAN)
    expect((await r.guard()).err).toContain('refused: alpha close: no live check after the last deploy yes')
    writeFileSync(join(r.dir, PLAN), open, 'latin1')
    expect(await start(r, seen)).toEqual(OK)
    expect(await next(r)).toStartWith('waiting for live; ')
    expect(await live(r, seen)).toEqual(OK)
    expect(await r.verb('close')).toEqual(OK)
    r.git('add', PLAN)
    expect(await r.guard()).toEqual(OK)
  })
})

describe('stale-gate: code that changed after the last gate is not deployed, whoever approves it', () => {
  test('both people approve a later commit: no deploy, no live check and no close until it is judged', async () => {
    const { r } = gated()
    r.put('app.txt', 'after the gate\n')
    const later = r.commit()
    expect(await answer(r, 'deploy', later)).toEqual(OK)
    expect(await answer(r, 'accept', later)).toEqual(OK)
    await refused(r, () => mayDeploy(r, later), 'changed after the last gate: app.txt; next: zstack-cli plan gate build ')
    await refused(r, () => live(r, later, 'touch ran'), 'changed after the last gate: app.txt')
    expect(await Bun.file(join(r.dir, 'ran')).exists()).toBe(false)
    // A live yes typed by hand does not close it either, for the verb and for the guard.
    const before = r.read()
    const typed = before.replace(/\n---\n/, '\na: live 1 yes agent ' + later + ' ' + H + '\n---\n')
    writeFileSync(join(r.dir, PLAN), typed, 'latin1')
    await refused(r, () => r.verb('close'), '1 file(s) of the live commit changed after the last gate')
    writeFileSync(join(r.dir, PLAN), typed.replace(/\n---\n/, '\nclose: ' + later + '\n---\n'), 'latin1')
    r.git('add', PLAN)
    expect((await r.guard()).err).toContain('refused: alpha close: 1 file(s) of the live commit changed after the last gate')
    writeFileSync(join(r.dir, PLAN), before, 'latin1')
    // Judged on that commit, the same two answers let it go.
    expect((await r.verb('gate', 'build', '--verdict', 'APPROVED', '--mode', 'gate', '--judge', 'same-session', '--judge-model', 'm', '--sha', later)).code).toBe(0)
    expect(await start(r, later)).toEqual(OK)
    expect(await live(r, later)).toEqual(OK)
    expect(await r.verb('close')).toEqual(OK)
  })

  test('the judged commit is gone: refused, and the refusal says how to go on', async () => {
    const { r, seen } = await approved()
    writeFileSync(join(r.dir, PLAN), r.read().replace(/^(v: build 1 \S+ \S+ \S+ m )[0-9a-f]{40}/m, '$1' + 'f'.repeat(40)), 'latin1')
    expectRefusal(await mayDeploy(r, seen), 'git cannot resolve a judged commit (if it is gone, gate again on the commit to deploy); next: git fetch')
    expect((await r.verb('gate', 'build', '--verdict', 'APPROVED', '--mode', 'gate', '--judge', 'same-session', '--judge-model', 'm', '--sha', seen)).code).toBe(0)
    expect(await start(r, seen)).toEqual(OK)
  })
})

describe('retry-clears-no: a failed live check stands until the owner says yes again', () => {
  test('a passing retry is not run, so it cannot clear the no', async () => {
    const { r, seen } = await approved()
    expectRefusal(await live(r, seen, 'false'), 'the check exited 1')
    await refused(r, () => live(r, seen, 'touch ran'), 'the check of ' + seen.slice(0, 7) + ' said no')
    expect(await Bun.file(join(r.dir, 'ran')).exists()).toBe(false)
    await refused(r, () => mayDeploy(r, seen), 'said no')
    expect((await r.verb('close')).code).toBe(1)
    await answer(r, 'deploy', seen)
    expect(await start(r, seen)).toEqual(OK)
    expect(await live(r, seen)).toEqual(OK)
    expect(await r.verb('close')).toEqual(OK)
  })
  test('a no that is written while the version is read stops the check', async () => {
    const { r, seen } = await approved()
    const no = 'a: live 1 no agent ' + seen + ' ' + H
    expectRefusal(await live(r, seen, 'touch ran', insert(no) + ' && echo ' + seen), 'said no')
    expect(await Bun.file(join(r.dir, 'ran')).exists()).toBe(false)
  })
  test('a deploy that began during the check leaves the yes unwritten', async () => {
    const { r, seen } = await approved()
    const began = 'a: deploying 1 yes agent ' + seen + ' ' + H
    expectRefusal(await live(r, seen, insert(began)), 'another deploy or live answer was written during the check')
    expect(answers(r).at(-1)).toBe(began)
  })
  test('a check that began before another one failed writes no yes', async () => {
    const { r, seen } = await approved()
    const no = 'a: live 1 no agent ' + seen + ' ' + H
    const result = await live(r, seen, insert(no))
    expectRefusal(result, 'another deploy or live answer was written during the check')
    expect(answers(r).at(-1)).toBe(no)
  })
})

describe('version-read-once: the version is read again after the check', () => {
  for (const [what, version] of [['another version runs', 'cat runs'], ['the version cannot be told', 'cat runs && ! test -e gone']] as const) {
    test('a passing check records a no when ' + what + ' by then', async () => {
      const { r, seen } = await approved()
      writeFileSync(join(r.dir, 'runs'), seen + '\n')
      const during = what === 'another version runs' ? 'echo ' + OLD + ' >runs' : 'touch gone'
      expectRefusal(await live(r, seen, during, version), 'after the check another version runs, or none can be read, no is recorded')
      expect(answers(r).at(-1)).toBe('a: live 1 no agent ' + seen + ' ' + H)
      expect((await r.verb('close')).code).toBe(1)
    })
  }
})

describe('gate-not-asked: no deploy and no live check while a phase is not judged', () => {
  const gate = (r: Repo, verdict: string, mode = 'gate'): Promise<Result> => r.verb('gate', 'build', '--verdict', verdict, '--mode', mode, '--judge', 'same-session', '--judge-model', 'm')
  test('sent back, amended, judged in a mode the lane does not take', async () => {
    const steps: [(r: Repo) => Promise<Result>, string][] = [
      [(r) => gate(r, 'REQUEST_CHANGES'), 'phase build has no current APPROVED v line'],
      [(r) => r.verb('amend', 'build', '--classes', 'output,unit', '--proof', CHECK, '--proof', 'true'), 'phase build was amended after its APPROVED v line'],
      [(r) => gate(r, 'APPROVED', 'bounded'), 'close needs build gated in mode gate or full'],
    ]
    for (const [step, why] of steps) {
      const { r, seen } = await approved()
      expect(await mayDeploy(r, seen)).toEqual(OK)
      expect((await step(r)).code).toBe(0)
      await refused(r, () => mayDeploy(r, seen), why)
      await refused(r, () => live(r, seen), why)
      expect((await gate(r, 'APPROVED')).code).toBe(0)
      expect(await mayDeploy(r, seen)).toEqual(OK)
    }
  })
})

describe('gate-against-guard: no gate by the author in mode full or on a high-risk plan', () => {
  const gate = (r: Repo, mode: string, judge: string): Promise<Result> => r.verb('gate', 'build', '--verdict', 'APPROVED', '--mode', mode, '--judge', judge, '--judge-model', 'opus')
  test('mode full by the author is refused on every lane, and any gate by the author on high-risk', async () => {
    const { r } = gated('pr')
    await refused(r, () => gate(r, 'full', 'same-session'), 'mode full needs an independent judge')
    expect((await gate(r, 'full', 'independent')).code).toBe(0)
    expect((await gate(r, 'gate', 'same-session')).code).toBe(0)
    const risky = gated('pr').r
    writeFileSync(join(risky.dir, PLAN), risky.read().replace('lane: normal', 'lane: high-risk'), 'latin1')
    for (const mode of ['gate', 'bounded', 'full']) await refused(risky, () => gate(risky, mode, 'same-session'), 'needs an independent judge')
  })
})

describe('ready-made-yes: nothing prints an answer for a person', () => {
  test('next and the refusals name the command and leave the answer open', async () => {
    const printed: string[] = []
    const say = async (call: Promise<Result>): Promise<void> => {
      const { out, err } = await call
      printed.push(...(out + err).split('\n').filter((line) => line.includes('zstack-cli plan answer')))
    }
    const { r, seen } = gated()
    await say(r.verb('next'))
    await answer(r, 'deploy', seen)
    await say(r.verb('next'))
    await answer(r, 'accept', seen)
    await live(r, seen, 'false')
    await say(r.verb('next'))
    await say(mayDeploy(r, seen))
    await answer(r, 'deploy', seen)
    await start(r, seen)
    await say(mayDeploy(r, seen))
    r.put('app.txt', 'v2\n')
    await say(mayDeploy(r, r.commit()))
    writeFileSync(join(r.dir, PLAN), r.read().replace('the shop takes orders', 'the shop is shut'), 'latin1')
    await say(r.verb('next'))
    r.git('add', PLAN)
    await say(r.guard())
    expect(printed.length).toBe(8)
    for (const line of printed) {
      expect(line).toMatch(/zstack-cli plan answer (goal|deploy|accept) <yes\|no> --by (owner|client)/)
      expect(line).not.toMatch(/answer \w+ (yes|no)\b/)
    }
  })
})

describe('failed-deploy: a deploy that was let go uses its yes up', () => {
  test('--start records it, and a failed one is not tried again on that yes', async () => {
    const { r, seen } = await approved()
    // Asking alone writes nothing, however often.
    for (let i = 0; i < 2; i++) expect(await mayDeploy(r, seen)).toEqual(OK)
    expect(answers(r).length).toBe(2)
    expect(await next(r)).toMatch(/^waiting for live; next: zstack-cli plan may-deploy .* --start\n$/)
    // The line names the commit that is deployed, not HEAD.
    r.commit()
    expect(await start(r, seen)).toEqual(OK)
    expect(answers(r).at(-1)).toBe('a: deploying 1 yes agent ' + seen + ' ' + H)
    expect(await next(r)).toStartWith('waiting for live; ')
    // The deploy command failed: the old version still runs.
    await refused(r, () => mayDeploy(r, seen), 'a deploy of ' + seen.slice(0, 7) + ' was started on the last deploy yes')
    await refused(r, () => start(r, seen), 'was started on the last deploy yes')
    await refused(r, () => r.verb('close'), 'the last live answer is not a yes')
    await answer(r, 'deploy', seen)
    expect(await start(r, seen)).toEqual(OK)
    expect(await live(r, seen)).toEqual(OK)
    expect(await r.verb('close')).toEqual(OK)
    r.git('add', PLAN)
    expect(await r.guard()).toEqual(OK)
  })
  test('one that did land goes on to the live check', async () => {
    const { r, seen } = await approved()
    await start(r, seen)
    expect((await start(r, seen, seen)).code).toBe(4)
    expect(answers(r).filter((line) => line.startsWith('a: deploying')).length).toBe(1)
    expect(await live(r, seen)).toEqual(OK)
  })
  test('a refused start and one of a version that already runs record nothing', async () => {
    const { r, seen } = await approved()
    const before = r.read()
    expect((await start(r, seen, seen)).code).toBe(4)
    expect((await r.verb('may-deploy', '--sha', seen, '--version-cmd', 'exit 9', '--start')).err).toMatch(REFUSAL)
    expect(r.read()).toBe(before)
  })
  test('two that start at once on one yes: the second is refused', async () => {
    for (const [line, why] of [['a: deploying 1 yes agent', 'was started on the last deploy yes'], ['a: accept 2 no client', 'no current yes to accept']] as const) {
      const { r, seen } = await approved()
      const other = line + ' ' + seen + ' ' + H
      // The other process writes while this one reads the running version.
      expectRefusal(await r.verb('may-deploy', '--sha', seen, '--version-cmd', insert(other) + ' && echo ' + OLD, '--start'), why)
      expect(answers(r).at(-1)).toBe(other)
      expect(answers(r).length).toBe(3)
    }
  })
  test('nobody types it', async () => {
    const { r, seen } = await approved()
    expect((await r.verb('answer', 'deploying', 'yes', '--by', 'agent', '--sha', seen)).code).toBe(2)
  })
})
