// zstack-cli pr may-merge: the rows scripts/ci/test-autonomous-run.sh --merge does not reach end to end.
import { afterAll, describe, expect, test } from 'bun:test'
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { removeTempDirs } from '../../helpers'
import { replayEnv } from '../check/replay'
import { zstackCli } from '../git/golden'
import { CHECK, pHash, PLAN, planText, repo, SHA, wantHash, type Repo } from '../plan/contract-fixture'

afterAll(removeTempDirs)

const ALL = 'output,unit,integration,property'
const GREEN = [{ __typename: 'CheckRun', workflowName: 'ci', name: 'test', startedAt: '1', conclusion: 'SUCCESS' }]

/** A job whose one phase holds a full independent verdict, and extra lines above the end of its block. */
function judged(until: string | null = 'merged', ...more: string[]): Repo {
  const r = repo()
  const base = r.git('rev-parse', 'HEAD')
  const contract = until === null ? [] : ['until: ' + until, 'roles: owner client']
  const goal = until === null ? [] : ['a: goal 1 yes owner ' + base + ' ' + wantHash(undefined, until)]
  r.put(PLAN, planText(['lane: normal', 'base: ' + base + ' rc=0', ...contract, 'phase: build', ...goal,
    'p: build 1 ' + ALL + '\t' + CHECK, 'v: build 1 APPROVED full independent opus ' + base + ' ' + pHash(ALL, CHECK), ...more.map((line) => line.replace('BASE', base))]))
  r.commit()
  return r
}
const yes = (ask: string, by: string): string => 'a: ' + ask + ' 1 yes ' + by + ' BASE ' + wantHash()

function mayMerge(r: Repo, pr: object | string = {}, args = ['7', '--plan', 'alpha']) {
  const bin = join(r.dir, '.git', 'fake')
  mkdirSync(bin, { recursive: true })
  const body = typeof pr === 'string' ? pr : JSON.stringify({ number: 7, state: 'OPEN', isDraft: false, mergeable: 'MERGEABLE', reviewDecision: '', headRefOid: r.git('rev-parse', 'HEAD'), statusCheckRollup: GREEN, ...pr })
  writeFileSync(join(bin, 'body'), body)
  writeFileSync(join(bin, 'gh'), '#!/bin/sh\ncat "' + join(bin, 'body') + '"\n')
  chmodSync(join(bin, 'gh'), 0o755)
  return zstackCli(['pr', 'may-merge', ...args], r.dir, { ...replayEnv(), PATH: bin + ':' + (process.env.PATH ?? '') })
}

describe('zstack-cli pr may-merge', () => {
  test('all checks at the head: exit 0 and only the head on stdout', () => {
    const r = judged()
    expect(mayMerge(r)).toMatchObject({ rc: 0, stdout: r.git('rev-parse', 'HEAD') + '\n', stderr: '' })
  })
  test('until live needs the deploy and the accept yes on this commit', () => {
    expect(mayMerge(judged('live')).stderr).toMatch(/^refused: deploy: .*\nrefused: accept: .*\n$/)
    const r = judged('live', yes('deploy', 'owner'), yes('accept', 'client'))
    expect(mayMerge(r).rc).toBe(0)
    // A verdict on the new head does not carry the old yes over.
    r.put('app.txt', 'v2\n')
    const head = r.commit()
    r.put(PLAN, r.read().replace(/^---\n(?=# alpha)/m, 'v: build 2 APPROVED full independent opus ' + head + ' ' + pHash(ALL, CHECK) + '\n---\n'))
    r.commit()
    expect(mayMerge(r).stderr).toBe('refused: deploy: the approved commit is not this head; next: zstack-cli plan next --plan alpha\n')
  })
  test('a run that does not go to a merge is the owner\'s', () => {
    expect(mayMerge(judged('pr')).stderr).toMatch(/^refused: until: the run goes until pr, not to a merge; [^\n]+\n$/)
    expect(mayMerge(judged(null)).stderr).toMatch(/^refused: until: the plan has no run contract; [^\n]+\n$/)
  })
  test('a Goal changed after its yes, a later refusal and an abandoned plan are refused', () => {
    const r = judged()
    r.put(PLAN, r.read().replace('the shop takes orders', 'the shop takes refunds'))
    r.commit()
    expect(mayMerge(r).stderr).toMatch(/^refused: goal: /)
    expect(mayMerge(judged('merged', 'v: build 2 REQUEST_CHANGES full independent opus BASE ' + pHash(ALL, CHECK))).stderr).toMatch(/^refused: review: /)
    expect(mayMerge(judged('merged', 'abandon: BASE\tdropped')).stderr).toMatch(/^refused: plan: it was abandoned/)
  })
  test('a second phase that was sent back is refused beside a judged one', () => {
    const r = judged()
    r.put(PLAN, r.read().replace('phase: build\n', 'phase: build\nphase: docs\n').replace(/^---\n(?=# alpha)/m,
      'p: docs 1 output\ttrue\nv: docs 1 REQUEST_CHANGES gate same-session m ' + r.git('rev-parse', 'HEAD') + ' ' + pHash('output', 'true') + '\n---\n'))
    r.commit()
    expect(mayMerge(r).stderr).toBe('refused: review: phase docs is not approved (changes); next: zstack-cli plan status --plan alpha\n')
  })
  test('the plan is read at the head, not from the working tree', () => {
    const r = judged('pr')
    writeFileSync(join(r.dir, PLAN), judged('merged').read())
    expect(mayMerge(r).stderr).toMatch(/^refused: until: /)
  })
  test('the plan is read at the PR head, not at the local HEAD', () => {
    const r = judged('pr')
    const head = r.git('rev-parse', 'HEAD')
    r.put(PLAN, judged('merged').read())
    r.commit()
    expect(mayMerge(r, { headRefOid: head }).stderr).toMatch(/^refused: until: /)
  })
  test('another plan changed after the verdict is a change', () => {
    const r = judged()
    r.put('.monows/plans/active/beta.md', '# beta\n')
    r.commit()
    expect(mayMerge(r).stderr).toMatch(/^refused: review: no independent full verdict covers this head/)
  })
  test('CI that did not run, or still runs behind an older pass, is not green', () => {
    const r = judged()
    const run = (more: object) => ({ ...GREEN[0], ...more })
    for (const checks of [[run({ conclusion: 'SKIPPED' }), run({ name: 'b', conclusion: 'NEUTRAL' })], [run({ status: 'COMPLETED' }), run({ status: 'QUEUED', conclusion: '', startedAt: null })], [1], [null]]) {
      expect(mayMerge(r, { statusCheckRollup: checks })).toMatchObject({ rc: 1, stderr: expect.stringMatching(/^refused: ci: [^\n]*\n$/) })
    }
    expect(mayMerge(r, { statusCheckRollup: [run({}), run({ name: 'b', conclusion: 'SKIPPED' })] }).rc).toBe(0)
  })
  test('a person who asked for changes on GitHub, and a conflict, stop it', () => {
    const r = judged()
    expect(mayMerge(r, { reviewDecision: 'CHANGES_REQUESTED' }).stderr).toMatch(/^refused: review: a reviewer on GitHub/)
    for (const mergeable of ['CONFLICTING', 'UNKNOWN', undefined]) expect(mayMerge(r, { mergeable }).stderr).toMatch(/^refused: pr: GitHub does not call it mergeable/)
  })
  test('a PR that is closed, a draft, unreadable or not fetched is refused', () => {
    const r = judged()
    for (const pr of [{ state: 'MERGED' }, { isDraft: true }, { isDraft: undefined }]) expect(mayMerge(r, pr).stderr).toMatch(/^refused: pr: it is not open/)
    for (const pr of ['', 'null', '[]', '"x"', { headRefOid: 'abc' }]) expect(mayMerge(r, pr)).toMatchObject({ rc: 1, stdout: '' })
    expect(mayMerge(r, { headRefOid: SHA }).stderr).toMatch(/does not have its head/)
    expect(mayMerge(r, { statusCheckRollup: null }).stderr).toMatch(/^refused: ci: 0 succeeded/)
    expect(mayMerge(r, {}, ['7', '--plan', 'other']).stderr).toMatch(/^refused: plan: no plan other at /)
  })
  test('a fix PR merges on the verdict and green CI, and on nothing less', () => {
    const args = ['7', '--plan', 'alpha', '--fix']
    const plain = (r: Repo): Repo => {
      r.put(PLAN, r.read().replace('p: build 1 ' + ALL, 'p: build 1 output').replaceAll(pHash(ALL, CHECK), pHash('output', CHECK)))
      r.commit()
      return r
    }
    const r = plain(judged())
    expect(mayMerge(r).stderr).toMatch(/^refused: app verify: .*\nrefused: formal checks: .*\n$/)
    expect(mayMerge(r, {}, args)).toMatchObject({ rc: 0, stdout: r.git('rev-parse', 'HEAD') + '\n', stderr: '' })
    for (const checks of [[], [GREEN[0], { ...GREEN[0], name: 'b', conclusion: '' }]]) expect(mayMerge(r, { statusCheckRollup: checks }, args).stderr).toMatch(/^refused: ci: [^\n]*\n$/)
    expect(mayMerge(r, { mergeable: 'CONFLICTING' }, args).stderr).toMatch(/^refused: pr: /)
    expect(mayMerge(r, { reviewDecision: 'CHANGES_REQUESTED' }, args).stderr).toMatch(/^refused: review: /)
    const gated = judged()
    gated.put(PLAN, gated.read().replace('APPROVED full independent', 'APPROVED gate independent'))
    gated.commit()
    expect(mayMerge(gated, {}, args).stderr).toMatch(/^refused: review: no independent full verdict/)
    expect(mayMerge(judged('merged', 'abandon: BASE\tdropped'), {}, args).stderr).toMatch(/^refused: plan: it was abandoned/)
    r.put('app.txt', 'v2\n')
    r.commit()
    expect(mayMerge(r, {}, args).stderr).toMatch(/^refused: review: no independent full verdict covers this head; [^\n]*\n$/)
    expect(mayMerge(judged('pr'), {}, args).stderr).toMatch(/^refused: until: the run goes until pr/)
    expect(mayMerge(judged('live', yes('deploy', 'owner'), yes('accept', 'client')), {}, args).stderr).toMatch(/^refused: until: --fix is for a plan that runs until merged/)
  })
  test('usage', () => {
    const r = judged()
    for (const args of [[], ['7'], ['--plan', 'alpha'], ['x', '--plan', 'alpha'], ['7', '8', '--plan', 'alpha'], ['7', '--plan', '../x'], ['7', '--fix'], ['7', '--plan', '--fix'], ['--fix', '--plan', 'alpha']]) expect(mayMerge(r, {}, args)).toMatchObject({ rc: 2, stdout: '' })
  })
})
