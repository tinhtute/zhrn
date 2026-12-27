// R1: the new lines round-trip, and every old block keeps its bytes.
import { describe, expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { appendRecord, BlockFormatError, parseBlock, serializeBlock, serializeRecord } from '../../../src/plan/block'
import { mergeBlocks } from '../../../src/plan/merge'
import { answered, changedSinceApproval, contractHash, lastAnswer, mayAnswer, readPlan, type Plan } from '../../../src/plan/model'
import { ASKS, UNTIL, type Contract } from '../../../src/plan/types'
import { body, goal, GOAL, latin1, PLAN, planText, SHA, SHA2, wantHash } from './contract-fixture'

const H = wantHash()
const CONTRACT = ['until: live', 'roles: owner client']
const LOCKED = ['lane: normal', ...CONTRACT, 'a: goal 1 yes owner ' + SHA + ' ' + H]
const PHASED = ['lane: normal', 'base: ' + SHA + ' rc=0', ...CONTRACT, 'phase: build', 'a: goal 1 yes owner ' + SHA + ' ' + H, 'p: build 1 output,unit\ttest -f app.txt']

function plan(block: string[], under = body()): Plan {
  const read = readPlan(planText(block, under))
  if (!read.ok) throw new Error(read.field + ': ' + read.rule)
  return read.plan
}
const goalOf = (under: string) => {
  const found = plan(LOCKED, under).goal()
  if (found === null) throw new Error('no Goal')
  return found
}
const C: Contract = { until: 'live', decides: 'owner', accepts: 'client' }

describe('R1: grammar', () => {
  const accepted: [string, string[]][] = [
    ['a draft: a lane and nothing else', ['lane: normal']],
    ['an abandoned draft', ['lane: normal', 'abandon: ' + SHA + '\tthe owner dropped it']],
    ['a locked plan before its phases', LOCKED],
    ['a locked plan with phases', PHASED],
    ['one role that both decides and accepts', ['lane: normal', 'until: pr', 'roles: owner owner']],
    ...UNTIL.map((until): [string, string[]] => ['until: ' + until, ['lane: normal', 'until: ' + until, 'roles: owner client']]),
    ...ASKS.map((ask): [string, string[]] => ['a: ' + ask, [...PHASED, 'a: ' + ask + ' 2 no owner ' + SHA2 + ' ' + H]]),
  ]
  for (const [name, lines] of accepted) {
    test('accepts ' + name + ' and writes the same bytes back', () => {
      const text = planText(lines)
      const parsed = parseBlock(text)
      expect(parsed.ok).toBe(true)
      if (parsed.ok) expect(serializeBlock(parsed.block)).toBe(text.slice(0, parsed.end))
    })
  }

  const answer = (line: string): string[] => [...LOCKED, line]
  const refused: [string, string[]][] = [
    ['until without roles', ['lane: normal', 'until: live']],
    ['roles without until', ['lane: normal', 'roles: owner client']],
    ['an unknown until', ['lane: normal', 'until: deployed', 'roles: owner client']],
    ['roles before until', ['lane: normal', 'roles: owner client', 'until: live']],
    ['one role', ['lane: normal', 'until: live', 'roles: owner']],
    ['three roles', ['lane: normal', 'until: live', 'roles: owner client boss']],
    ['a role that is not lower case', ['lane: normal', 'until: live', 'roles: Owner client']],
    ['a second until', ['lane: normal', 'until: live', 'until: pr', 'roles: owner client']],
    ['a contract above the base', ['lane: normal', ...CONTRACT, 'base: ' + SHA + ' rc=0', 'phase: build', PHASED.at(-1)!]],
    ['a contract below a phase', ['lane: normal', 'base: ' + SHA + ' rc=0', 'phase: build', ...CONTRACT, PHASED.at(-1)!]],
    ['an unknown ask', answer('a: merge 1 yes owner ' + SHA + ' ' + H)],
    ['an answer that is not yes or no', answer('a: accept 1 maybe client ' + SHA + ' ' + H)],
    ['seq 0', answer('a: accept 0 yes client ' + SHA + ' ' + H)],
    ['a seq with a leading zero', answer('a: accept 01 yes client ' + SHA + ' ' + H)],
    ['a short sha', answer('a: accept 1 yes client ' + SHA.slice(0, 12) + ' ' + H)],
    ['an 11-character hash', answer('a: accept 1 yes client ' + SHA + ' ' + H.slice(1))],
    ['a missing hash', answer('a: accept 1 yes client ' + SHA)],
    ['an answer in a block without a contract', ['lane: normal', 'a: goal 1 yes owner ' + SHA + ' ' + H]],
    ['a contract below the end line', ['lane: normal', 'abandon: ' + SHA + '\tdropped', ...CONTRACT]],
    ['a base below the end line of a draft', ['lane: normal', 'abandon: ' + SHA + '\tdropped', 'base: ' + SHA + ' rc=0']],
    ['a line between until and roles', ['lane: normal', 'until: live', 'phase: build', 'roles: owner client']],
    ['agent as the role that decides', ['lane: normal', 'until: live', 'roles: agent client']],
    ['agent as the role that accepts', ['lane: normal', 'until: live', 'roles: owner agent']],
    ['an answer with a tab', answer('a: accept 1 yes client ' + SHA + '\t' + H)],
    ['an answer by a name that is not lower case', answer('a: accept 1 yes Client ' + SHA + ' ' + H)],
    ['the same ask and seq twice', answer('a: goal 1 no owner ' + SHA2 + ' ' + H)],
    ['a phase after an answer', answer('phase: build')],
    ...ASKS.map((ask): [string, string[]] => ['a contract plan with a phase named ' + ask, ['lane: normal', ...CONTRACT, 'phase: ' + ask]]),
    ['a proof set without phases', ['lane: normal', 'p: build 1 output\ttrue']],
    ['a verdict without phases', ['lane: normal', 'v: build 1 BLOCKED - - - - -']],
    ['a close without phases', ['lane: normal', 'close: ' + SHA]],
  ]
  for (const [name, lines] of refused) {
    test('refuses ' + name + ' as malformed', () => {
      const parsed = parseBlock(planText(lines))
      expect(parsed.ok).toBe(false)
      if (!parsed.ok) expect(parsed.reason).toBe('malformed')
    })
  }

  test('a plan without a contract may still name a phase after an ask', () => {
    for (const ask of ASKS) expect(parseBlock(planText(['lane: normal', 'phase: ' + ask])).ok).toBe(true)
  })

  test('the serialiser refuses a contract or an answer the grammar cannot hold', () => {
    const { block } = plan(PHASED)
    const last = lastAnswer(block, 'goal')!
    for (const contract of [null, { ...C, decides: 'agent' }, { ...C, accepts: 'client\nphase: more' }, { ...C, decides: 'a b' }]) {
      expect(() => serializeBlock({ ...block, contract })).toThrow(BlockFormatError)
    }
    for (const bad of [{ by: 'a b' }, { seq: 0 }, { sha: 'abc' }, { contractHash: H + '0' }]) {
      expect(() => serializeRecord({ ...last, ...bad })).toThrow(BlockFormatError)
    }
  })

  test('an answer appended through appendRecord adds one line and keeps the body', () => {
    const text = planText(PHASED)
    const parsed = parseBlock(text)
    if (!parsed.ok) throw new Error(parsed.rule)
    const next = appendRecord(text, parsed.end, { kind: 'a', ask: 'deploy', seq: 1, answer: 'yes', by: 'owner', sha: SHA2, contractHash: H })
    expect(next).toBe(planText([...PHASED, 'a: deploy 1 yes owner ' + SHA2 + ' ' + H]))
  })

  test('every plan of this repository that has a block keeps its bytes and has no contract unless it says so', () => {
    const plans = join(import.meta.dir, '../../../../.monows/plans')
    let seen = 0
    for (const dir of ['active', 'completed']) {
      for (const name of readdirSync(join(plans, dir)).filter((n) => n.endsWith('.md'))) {
        const text = readFileSync(join(plans, dir, name), 'latin1')
        const parsed = parseBlock(text)
        if (!parsed.ok) continue
        seen += 1
        expect(serializeBlock(parsed.block)).toBe(text.slice(0, parsed.end))
        expect(parsed.block.contract !== null).toBe(/^until: /m.test(text.slice(0, parsed.end)))
      }
    }
    expect(seen).toBeGreaterThan(0)
  })
})

test('merge keeps the contract and the answers of a plan both sides left alone', () => {
  const { block } = plan(PHASED)
  expect(block.contract).toEqual(C)
  expect(mergeBlocks(block, block, block)).toEqual({ ok: true, block })
})

describe('R1: the contract hash', () => {
  test('is 12 hex over until, roles and the Goal section', () => {
    expect(contractHash(C, goalOf(body()))).toBe(H)
  })
  test('reads a non-ASCII Goal as the bytes of the file', () => {
    const lines = goal('- note: đặt hàng — café')
    expect(contractHash(C, goalOf(latin1(body(lines))))).toBe(wantHash(lines))
  })
  test('tells two invalid bytes apart: 0xff to 0xfe moves it', () => {
    const [ff, fe] = ['\xff', '\xfe'].map((byte) => goal('- note: ' + byte)) as [string[], string[]]
    expect(contractHash(C, goalOf(body(ff)))).toBe(wantHash(ff, 'live', 'owner client', 'latin1'))
    expect(contractHash(C, goalOf(body(fe)))).not.toBe(contractHash(C, goalOf(body(ff))))
  })
  test('throws on a Goal that was not read as bytes', () => {
    expect(() => contractHash(C, goalOf(body(goal('- note: đặt hàng'))))).toThrow('latin1')
  })
  test('does not move when only Log, Validation or trailing blank lines change', () => {
    expect(contractHash(C, goalOf(body() + '- 2026 entry\n'))).toBe(H)
    expect(contractHash(C, goalOf(body([...GOAL, '', ''])))).toBe(H)
  })
  test('moves with the Goal, until and each role, and with roles swapped', () => {
    const g = goalOf(body())
    const all = [
      H,
      contractHash(C, goalOf(body(goal('- non-goals: none')))),
      contractHash({ ...C, until: 'pr' }, g),
      contractHash({ ...C, decides: 'boss' }, g),
      contractHash({ ...C, accepts: 'boss' }, g),
      contractHash({ until: 'live', decides: 'client', accepts: 'owner' }, g),
    ]
    expect(new Set(all).size).toBe(all.length)
  })
})

describe('R1: reading answers', () => {
  const a = (seq: number, yes: string, hash = H): string => 'a: deploy ' + seq + ' ' + yes + ' owner ' + SHA + ' ' + hash
  test('the highest seq wins, whatever the order in the file', () => {
    const p = plan([...PHASED, a(2, 'yes'), a(1, 'no')])
    expect(lastAnswer(p.block, 'deploy')?.seq).toBe(2)
    expect(answered(p, 'deploy')).toBe(true)
  })
  test('no answer, a later no, and a yes on an older Goal all count as not answered', () => {
    expect(lastAnswer(plan(PHASED).block, 'deploy')).toBeNull()
    expect(answered(plan(PHASED), 'deploy')).toBe(false)
    expect(answered(plan([...PHASED, a(1, 'yes'), a(2, 'no')]), 'deploy')).toBe(false)
    expect(answered(plan([...PHASED, a(1, 'yes', 'f'.repeat(12))]), 'deploy')).toBe(false)
  })
  test('a second ## Goal answers nothing, and its line is named', () => {
    const twice = body() + '## Goal\n- outcome: another\n'
    const p = plan([...PHASED, a(1, 'yes')], twice)
    expect(p.goal()?.second).toBe(planText([...PHASED, a(1, 'yes')], twice).split('\n').lastIndexOf('## Goal') + 1)
    expect(answered(p, 'deploy')).toBe(false)
    expect(goalOf(body()).second).toBeNull()
  })
  test('a plan without a Goal or without a contract answers nothing', () => {
    expect(answered(plan([...PHASED, a(1, 'yes')], '# alpha\n'), 'deploy')).toBe(false)
    expect(answered(plan(['lane: normal']), 'goal')).toBe(false)
  })
  test('mayAnswer: the owner decides, the client accepts, the command alone answers live', () => {
    const who = (contract: Contract) => ASKS.map((ask) => ['owner', 'client', 'agent'].filter((by) => mayAnswer(contract, ask, by)))
    expect(who(C)).toEqual([['owner', 'agent'], ['owner'], ['client'], ['agent'], ['agent']])
    // Below until: live there is no deploy to approve or to check.
    expect(who({ ...C, until: 'merged' })).toEqual([['owner', 'agent'], [], ['client'], [], []])
  })
})

describe('R11: changedSinceApproval', () => {
  const HEAD = 'c'.repeat(40)
  const yes = (deploy = 'yes', accept = 'yes', hash = H) => plan([...PHASED, 'a: deploy 1 ' + deploy + ' owner ' + SHA + ' ' + H, 'a: accept 1 ' + accept + ' client ' + SHA2 + ' ' + hash])
  test('joins what changed since each approved commit, sorted, each path once', () => {
    const asked: string[][] = []
    const diff = (from: string, to: string): string[] => (asked.push([from, to]), from === SHA ? ['b.txt', 'app.txt'] : ['app.txt', 'c.txt'])
    expect(changedSinceApproval(yes(), 'alpha', HEAD, diff)).toEqual(['app.txt', 'b.txt', 'c.txt'])
    expect(asked).toEqual([[SHA, HEAD], [SHA2, HEAD]])
    expect(changedSinceApproval(yes(), 'alpha', HEAD, () => [])).toEqual([])
  })
  test('leaves out this plan in active/ and completed/, and no other plan', () => {
    const other = '.monows/plans/active/alpha-two.md'
    expect(changedSinceApproval(yes(), 'alpha', HEAD, () => [PLAN, '.monows/plans/completed/alpha.md', other])).toEqual([other])
  })
  test('is null, a refusal, when git cannot resolve either commit or an approval is not a current yes', () => {
    for (const gone of [SHA, SHA2]) expect(changedSinceApproval(yes(), 'alpha', HEAD, (from) => (from === gone ? null : []))).toBeNull()
    for (const p of [yes('no'), yes('yes', 'no'), yes('yes', 'yes', 'f'.repeat(12)), plan(PHASED)]) expect(changedSinceApproval(p, 'alpha', HEAD, () => [])).toBeNull()
  })
})
