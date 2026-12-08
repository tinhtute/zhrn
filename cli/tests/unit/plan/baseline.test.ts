import { describe, expect, test } from 'bun:test'
import { baseFromLog } from '../../../src/plan/baseline'

const SHA = '19352c5879245dffe905b540e2a97f63cd5f22b8'
const OTHER = 'be78e52b8c8242d0b7b0c8ec15ff1bb5525f470b'

function plan(logLines: string[]): string {
  return ['# demo', '', '## Log', ...logLines, '', '## Validation', ''].join('\n')
}

describe('baseFromLog', () => {
  test('derives the first baseline SHA and its first non-zero rc (the swarm Log shape)', () => {
    const result = baseFromLog(plan([
      `- 2026-12-08T05:31:00Z — sync — decision — baseline: ${SHA} grep -q notice rc=1`,
      `- 2026-12-08T05:31:10Z — sync — decision — baseline: ${SHA} cd cli && bun test rc=0`,
    ]))
    expect(result).toEqual({ ok: true, sha: SHA, rc: 1, lines: 2 })
  })

  test('a later baseline naming another SHA leaves the first SHA unchanged', () => {
    const result = baseFromLog(plan([
      `- 2026-12-08T05:31:00Z — sync — decision — baseline: ${SHA} first rc=1`,
      `- 2026-12-08T06:00:00Z — build — decision — baseline: ${OTHER} later rc=0`,
    ]))
    expect(result).toEqual({ ok: true, sha: SHA, rc: 1, lines: 1 })
  })

  test('rc is 0 when every baseline for the first SHA passed', () => {
    const result = baseFromLog(plan([
      `- 2026-12-08T05:31:00Z — sync — decision — baseline: ${SHA} first rc=0`,
      `- 2026-12-08T05:31:10Z — sync — decision — baseline: ${SHA} second rc=0`,
    ]))
    expect(result).toEqual({ ok: true, sha: SHA, rc: 0, lines: 2 })
  })

  test('a missing ## Log heading is a reason', () => {
    expect(baseFromLog('# demo\n')).toEqual({ ok: false, reason: 'no-log' })
  })

  test('a Log without a baseline line is a reason', () => {
    expect(baseFromLog(plan(['- 2026-12-08T00:00:00Z — sync — decision — no baseline here']))).toEqual({ ok: false, reason: 'no-baseline' })
  })

  test('the derived rc above 255 is a reason', () => {
    expect(baseFromLog(plan([
      `- 2026-12-08T05:31:00Z — sync — decision — baseline: ${SHA} first rc=999`,
    ]))).toEqual({ ok: false, reason: 'rc-above-255', rc: 999 })
  })

  test('baseline lines outside ## Log do not count', () => {
    const text = ['# demo', '', '## Notes', `- baseline: ${SHA} x rc=1`, '', '## Log', '- no baseline', ''].join('\n')
    expect(baseFromLog(text)).toEqual({ ok: false, reason: 'no-baseline' })
  })
})
