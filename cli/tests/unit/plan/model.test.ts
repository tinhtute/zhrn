import { describe, expect, test } from 'bun:test'
import { proofSetHash } from '../../../src/plan/block'
import { approvable, phaseDone, readBody, readPlan, REQUIRED_CLASSES, type Plan } from '../../../src/plan/model'
import type { ProofSet } from '../../../src/plan/types'

const SHA = 'd0a5287b830db2c5ca2e02521ed45c696343d3a4'
const HASH = proofSetHash({ kind: 'p', phase: 'x', seq: 1, classes: ['output'], proofs: ['true'] } as ProofSet)
const OTHER = '0123456789ab'
const v = (phase: string, seq: number, verdict: string, hash = HASH): string => `v: ${phase} ${seq} ${verdict} gate independent opus ${SHA} ${hash}\n`
const BODY = `# Title

## Goal
- outcome: one reader,
  wrapped here
- success_signal: 0 differences
- actors: nobody
- requirements:
  - R1: refuses v2 | acceptance: \`bun test a\`; \`bun test b\` | source: owner
  - R2: no commands
- non-goals:
  - NG1: a new line kind


## Log
- 2026-12-24T01:02:03Z — a/t1 — decision — picked one — not two
  and why
- 2026-12-24T01:02:04Z — a — note — whole phase

- prose only

## Validation
- phase \`a\` — APPROVED
  - verdict: \`APPROVED\` by opus
  - judged_sha: ${SHA}
- sub-phase b, no name

## Log
- second section
## Log 
- not this heading
`

function plan(records: string, phases = 'phase: a\nphase: b\nafter: b a\n', body = BODY): Plan {
  const read = readPlan(`---\nzhrn-plan: 1\nlane: tiny\n${phases}${records}---\n${body}`)
  if (!read.ok) throw new Error(`line ${read.line}: ${read.rule}`)
  return read.plan
}

describe('phases', () => {
  const P = 'p: a 1 output\ttrue\n'
  const cases: [string, string, string][] = [
    ['no proof set', '', 'open'],
    ['no v line', P, 'open'],
    ['approved', P + v('a', 1, 'APPROVED'), 'done'],
    ['approved with requests', P + v('a', 1, 'APPROVE_WITH_REQUESTS'), 'done'],
    ['approved, then amended', P + v('a', 1, 'APPROVED') + 'p: a 2 output\tfalse\n', 'stale'],
    ['approval of another hash', P + v('a', 1, 'APPROVED', OTHER), 'stale'],
    ['changes requested', P + v('a', 1, 'REQUEST_CHANGES'), 'changes'],
    ['blocked', P + 'v: a 1 BLOCKED - - - - -\n', 'blocked'],
    ['unblocked', P + 'v: a 1 BLOCKED - - - - -\nv: a 2 UNBLOCKED - - - - -\n', 'open'],
  ]
  for (const [name, records, status] of cases) {
    test(`${name}: ${status}`, () => {
      const read = plan(records)
      expect(read.phase('a')?.status).toBe(status as 'open')
      expect(phaseDone(read.block, 'a')).toBe(status === 'done')
      expect(read.phases().map((ph) => [ph.name, ph.after])).toEqual([['a', []], ['b', ['a']]])
      expect(read.phase('b')?.status).toBe('open')
    })
  }

  test('an undeclared phase is null, and each lane names its classes', () => {
    expect(plan('').phase('zz')).toBeNull()
    expect(REQUIRED_CLASSES).toEqual({ tiny: ['output'], normal: ['output', 'unit'], 'high-risk': ['output', 'unit', 'integration'] })
    expect((['APPROVED', 'APPROVE_WITH_REQUESTS', 'REQUEST_CHANGES', 'BLOCKED', 'UNBLOCKED'] as const).filter(approvable)).toEqual(['APPROVED', 'APPROVE_WITH_REQUESTS'])
  })
})

describe('body', () => {
  test('goal', () => {
    expect(readBody(BODY, 0).goal()).toEqual({
      bytes: BODY.slice(BODY.indexOf('- outcome'), BODY.indexOf('\n\n\n## Log')),
      second: null,
      unread: null,
      outcome: 'one reader, wrapped here',
      successSignal: '0 differences',
      requirements: [
        { id: 'R1', text: 'refuses v2', checks: ['bun test a', 'bun test b'], source: 'owner' },
        { id: 'R2', text: 'no commands', checks: [], source: null },
      ],
      nonGoals: ['NG1: a new line kind'],
    })
    expect(readBody('# No sections\n', 0).goal()).toBeNull()
  })

  test('log: every exact `## Log` section, in either spelling of the dash', () => {
    for (const text of [BODY, Buffer.from(BODY, 'utf8').toString('latin1')]) {
      const log = readBody(text, 0).log()
      expect(log.map(({ at, phase, task, kind }) => [at, phase, task, kind])).toEqual([
        ['2026-12-24T01:02:03Z', 'a', 't1', 'decision'],
        ['2026-12-24T01:02:04Z', 'a', null, 'note'],
        [null, null, null, null],
        [null, null, null, null],
      ])
      expect(log.map((entry) => entry.text).slice(1)).toEqual(['whole phase', 'prose only', 'second section'])
      expect(log[0]?.text).toEndWith('not two\n  and why')
    }
  })

  test('log: text of characters reads only the real dash, text of bytes only its three bytes', () => {
    const line = (dash: string): string => `- 2026-12-24T01:02:03Z ${dash} a ${dash} decision ${dash} x\n`
    const bytes = '\xe2\x80\x94'
    const kinds = (text: string): (string | null)[] => readBody('## Log\n' + text, 0).log().map((entry) => entry.kind)
    expect(kinds(line('—') + line(bytes))).toEqual(['decision', null])
    expect(kinds(line(bytes))).toEqual(['decision'])
    // one character no byte can hold, anywhere in the text, makes it text of characters
    expect(kinds(line(bytes) + '- prose → more\n')).toEqual([null, null])
  })

  test('log: a place is any word, and its first slash ends the phase', () => {
    const place = (text: string): unknown => {
      const entry = readBody(`## Log\n- 2026-12-24T01:02:03Z — ${text} — decision — x\n`, 0).log()[0]
      return [entry?.phase, entry?.task, entry?.kind]
    }
    expect(place('a/t1/x')).toEqual(['a', 't1/x', 'decision'])
    expect(place('/a')).toEqual(['', 'a', 'decision'])
    expect(place('a/')).toEqual(['a', '', 'decision'])
    expect(place('/')).toEqual(['', '', 'decision'])
    expect(place('a b')).toEqual([null, null, null])
  })

  test('validation: the phase is named on the first line only', () => {
    const phases = readBody('## Validation\n- no name\n  - phase `a`\n- none\nphase b\n- phase `c`\n  - phase `d`\n', 0).validation().map((entry) => entry.phase)
    expect(phases).toEqual([null, null, 'c'])
  })

  test('validation: phase and fields, backticks dropped', () => {
    const [first, second, ...more] = readBody(BODY, 0).validation()
    expect(more).toEqual([])
    expect([first?.phase, first?.field('verdict'), first?.field('judged_sha'), first?.field('judge')]).toEqual(['a', 'APPROVED by opus', SHA, null])
    expect([second?.phase, second?.raw]).toEqual([null, '- sub-phase b, no name'])
  })

  test('validation: only a line feed ends a line, and a key repeated on one line counts last', () => {
    const field = (sub: string): unknown => readBody(`## Validation\n- a\n${sub}\n`, 0).validation()[0]?.field('k')
    for (const end of ['\r', '\u2028', '\u2029', '\x85']) expect(field(`  - x${end}  - k: v`), JSON.stringify(end)).toBeNull()
    expect(field('  - k: one k: two\n  - k: three')).toBe('two')
  })

  test('entry lines count from the top of the file, block included', () => {
    const read = plan('')
    const file = `---\nzhrn-plan: 1\nlane: tiny\nphase: a\nphase: b\nafter: b a\n---\n${BODY}`.split('\n')
    for (const entry of [...read.log(), ...read.validation()]) expect(entry.raw).toStartWith(file[entry.line - 1] as string)
  })
})

test('readPlan passes a block error through', () => {
  expect(readPlan(BODY)).toMatchObject({ ok: false, reason: 'absent' })
  expect(readPlan('---\nzhrn-plan: 2\n---\n')).toMatchObject({ ok: false, reason: 'unsupported' })
  expect(readPlan('---\nzhrn-plan: 1\n---\n')).toMatchObject({ ok: false, reason: 'malformed' })
})

test('the body is not scanned until a section is asked for, then once', () => {
  const read = plan('')
  const real = String.prototype.split
  let splits = 0
  String.prototype.split = function (this: string, ...args: unknown[]) {
    splits += 1
    return Reflect.apply(real, this, args)
  } as typeof real
  try {
    read.phases()
    expect(splits).toBe(0)
    read.log()
    expect(splits).toBeGreaterThan(0)
    const after = splits
    read.log()
    expect(splits).toBe(after)
  } finally {
    String.prototype.split = real
  }
})
