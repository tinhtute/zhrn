import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseBlock, proofSetHash } from '../../../src/plan/block'
import { checkMessage, isConventionalSubject, prepareMessage, subjectOf, trailerLine, trailerPhase } from '../../../src/plan/trailer'
import { ASKS, type Block } from '../../../src/plan/types'

const SHA = 'a'.repeat(40)
const H = proofSetHash({ classes: ['output'], proofs: ['bun test'] })
const HEAD = ['lane: normal', 'phase: build', 'phase: ship', 'p: build 1 output\tbun test', 'p: ship 1 output\tbun test']
const OK = (phase: string, seq = 1): string => 'v: ' + phase + ' ' + seq + ' APPROVED gate same-session m ' + SHA + ' ' + H

function block(...lines: string[]): Block {
  const parsed = parseBlock(['---', 'zhrn-plan: 1', ...lines, '---', ''].join('\n'))
  if (!parsed.ok) throw new Error(parsed.field + ': ' + parsed.rule)
  return parsed.block
}

describe('trailer line and phase', () => {
  test('the trailer reads Plan: <slug> phase: <phase>', () => {
    expect(trailerLine({ slug: 'zhrn-plan-state', phase: 'build' })).toBe('Plan: zhrn-plan-state phase: build')
  })

  test('a new plan names its first phase', () => {
    expect(trailerPhase(null, block(...HEAD))).toBe('build')
  })

  test('a gate names the phase of the v line it adds', () => {
    expect(trailerPhase(block(...HEAD, OK('build')), block(...HEAD, OK('build'), OK('ship')))).toBe('ship')
  })

  test('an amend names the phase of the p line it adds', () => {
    expect(trailerPhase(block(...HEAD), block(...HEAD, 'p: ship 2 output\tbun test tests'))).toBe('ship')
  })

  test('a close names "close"', () => {
    const done = [...HEAD, OK('build'), OK('ship')]
    const ended = block(...done, 'close: ' + SHA)
    expect(trailerPhase(block(...done), ended)).toBe('close')
    expect(trailerPhase(ended, ended)).toBe('ship')
  })

  test('an abandon names "abandon"', () => {
    const ended = block(...HEAD, 'abandon: ' + SHA + '\towner dropped it')
    expect(trailerPhase(block(...HEAD), ended)).toBe('abandon')
    // A later commit, say the move to completed/, adds no line: still no open phase.
    expect(trailerPhase(ended, ended)).toBe('abandon')
  })

  test('a body-only change names the first phase not done', () => {
    const lines = [...HEAD, OK('build')]
    expect(trailerPhase(block(...lines), block(...lines))).toBe('ship')
  })
})

describe('trailer of a contract plan', () => {
  const CONTRACT = ['until: live', 'roles: owner client']
  const A = (ask: string, seq = 1): string => 'a: ' + ask + ' ' + seq + ' yes owner ' + SHA + ' ' + H
  const PHASED = ['lane: normal', ...CONTRACT, ...HEAD.slice(1)]
  for (const ask of ASKS) {
    test('an answer names its ask: ' + ask, () => {
      expect(trailerPhase(block(...PHASED), block(...PHASED, A(ask)))).toBe(ask)
    })
  }

  test('a draft names "goal", on the commit that adds it and later', () => {
    const draft = block('lane: normal')
    expect(trailerPhase(null, draft)).toBe('goal')
    expect(trailerPhase(draft, draft)).toBe('goal')
    expect(trailerPhase(draft, block('lane: normal', 'abandon: ' + SHA + '\tdropped'))).toBe('abandon')
  })

  test('a lock names "goal", and the commit that adds the phases names the first one', () => {
    const locked = block('lane: normal', ...CONTRACT, A('goal'))
    expect(trailerPhase(block('lane: normal'), locked)).toBe('goal')
    expect(trailerPhase(locked, locked)).toBe('goal')
    const [p1, p2] = HEAD.slice(-2) as [string, string]
    expect(trailerPhase(locked, block('lane: normal', ...CONTRACT, 'phase: build', 'phase: ship', A('goal'), p1, p2))).toBe('build')
  })
})

describe('prepareMessage', () => {
  const t = [{ slug: 'demo', phase: 'build' }]

  test('adds the trailer below the body, above git comment lines', () => {
    expect(prepareMessage('feat: x\n\nbody\n# Please enter the commit message\n', t)).toBe('feat: x\n\nbody\n\nPlan: demo phase: build\n# Please enter the commit message\n')
  })

  test('is idempotent', () => {
    const once = prepareMessage('feat: x\n', t)
    expect(once).toBe('feat: x\n\nPlan: demo phase: build\n')
    expect(prepareMessage(once, t)).toBe(once)
  })

  test('adds one line per staged plan and leaves the message alone when none is staged', () => {
    expect(prepareMessage('feat: x\n', [...t, { slug: 'other', phase: 'close' }])).toBe('feat: x\n\nPlan: demo phase: build\nPlan: other phase: close\n')
    expect(prepareMessage('feat: x\n', [])).toBe('feat: x\n')
  })

  test('keeps an empty template usable: the subject line stays blank above the trailer', () => {
    expect(prepareMessage('\n# comment\n', t)).toBe('\n\nPlan: demo phase: build\n\n# comment\n')
  })

  test('ignores text below the scissors line', () => {
    const scissors = '# ------------------------ >8 ------------------------'
    expect(prepareMessage('feat: x\n' + scissors + '\ndiff --git\n', t)).toBe('feat: x\n\nPlan: demo phase: build\n' + scissors + '\ndiff --git\n')
  })
})

describe('checkMessage', () => {
  const t = [{ slug: 'demo', phase: 'build' }]

  test('accepts a conventional subject with the matching trailer', () => {
    expect(checkMessage('feat(plan): x\n\nPlan: demo phase: build\n', t)).toEqual([])
  })

  test('rejects a missing trailer and names the fix', () => {
    const [refusal] = checkMessage('feat: x\n', t)
    expect(refusal).toEqual({ field: 'trailer', rule: 'missing "Plan: demo phase: build"', next: 'git commit --trailer "Plan: demo phase: build"' })
  })

  test('rejects a mismatched trailer', () => {
    const [refusal] = checkMessage('feat: x\n\nPlan: demo phase: ship\n', t)
    expect(refusal?.rule).toBe('"Plan: demo phase: ship" does not match the staged block, which calls for "Plan: demo phase: build"')
  })

  test('accepts no trailer when no plan is staged', () => {
    expect(checkMessage('fix: y\n', [])).toEqual([])
  })

  test('a trailer in a comment line does not count', () => {
    expect(checkMessage('feat: x\n# Plan: demo phase: build\n', t)).toHaveLength(1)
  })

  test('the conventional check reads the subject only: a conventional line in the body does not pass', () => {
    const [refusal] = checkMessage('update stuff\n\nfeat: hidden deeper\n', [])
    expect(refusal?.field).toBe('subject')
    expect(checkMessage('# comment first\n\nfix(cli): real subject\n\nnot: conventional body\n', [])).toEqual([])
  })

  test('subjects git writes itself pass', () => {
    expect(subjectOf('\n# c\nMerge branch x\n')).toBe('Merge branch x')
    for (const subject of ['Merge branch x', 'Revert "feat: x"', 'fixup! feat: x', 'feat!: breaking', 'chore(deps): bump']) {
      expect(isConventionalSubject(subject)).toBe(true)
    }
    for (const subject of ['Update x', 'feat:no space', 'wip: x', '']) {
      expect(isConventionalSubject(subject)).toBe(false)
    }
  })
})

// The same list drives the bash commit-msg hook in scripts/ci/test-guards.sh (plan formal-gate, R3).
const SUBJECTS = join(import.meta.dir, '../../../../scripts/ci/fixtures/conventional-subjects.tsv')
const ROWS = readFileSync(SUBJECTS, 'utf8')
  .split('\n')
  .filter((line) => line !== '' && !line.startsWith('#'))
  .map((line) => {
    const [subject, verdict, ...rest] = line.split('\t')
    if (subject === undefined || (verdict !== 'accept' && verdict !== 'refuse') || rest.length > 0) throw new Error('bad fixture row: ' + line)
    return { subject, verdict }
  })

describe('the shared conventional-subjects fixture', () => {
  test('has rows of both verdicts, feat!: x and feat(scope)!: x accepted and feat x refused', () => {
    const verdict = (s: string): string | undefined => ROWS.find((r) => r.subject === s)?.verdict
    expect(verdict('feat!: x')).toBe('accept')
    expect(verdict('feat(scope)!: x')).toBe('accept')
    expect(verdict('feat x')).toBe('refuse')
  })

  for (const { subject, verdict } of ROWS) {
    test(verdict + 's ' + JSON.stringify(subject), () => {
      expect(isConventionalSubject(subject)).toBe(verdict === 'accept')
      const refusals = checkMessage(subject + '\n', [])
      expect(refusals.some((r) => r.field === 'subject')).toBe(verdict === 'refuse')
    })
  }
})
