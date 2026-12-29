import { describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runVerbWith, type VerbDeps } from '../../../src/plan/verbs'
import { EXIT, type PlanContext } from '../../../src/plan/types'

const SHA = '19352c5879245dffe905b540e2a97f63cd5f22b8'
const OTHER = 'be78e52b8c8242d0b7b0c8ec15ff1bb5525f470b'
const ACTIVE = '.monows/plans/active'

function repo(): string {
  const root = mkdtempSync(join(tmpdir(), 'zstack-cli-base-'))
  mkdirSync(join(root, '.git'))
  mkdirSync(join(root, ACTIVE), { recursive: true })
  return root
}

const planPath = (root: string): string => join(root, ACTIVE, 'alpha.md')

function deps(): VerbDeps {
  return { resolveHead: async () => OTHER, runProof: async () => 0 }
}

async function run(root: string, args: string[] = []): Promise<{ code: number; out: string; err: string }> {
  let out = ''
  let err = ''
  const ctx: PlanContext = { cwd: root, env: {}, stdout: (t) => (out += t), stderr: (t) => (err += t) }
  const code = await runVerbWith('base', args, ctx, deps())
  return { code, out, err }
}

function block(baseLine?: string): string {
  return [
    '---',
    'zhrn-plan: 1',
    'lane: high-risk',
    ...(baseLine === undefined ? [] : [baseLine]),
    'phase: build',
    'p: build 1 output,unit,integration\tbun test',
    '---',
  ].join('\n') + '\n'
}

function writePlan(root: string, text: string): void {
  writeFileSync(planPath(root), text, 'utf8')
}

function seed(root: string, options: { base?: string; rc?: number; tail?: string } = {}): string {
  const rc = options.rc ?? 1
  const text = block(options.base) + [
    '# alpha',
    '',
    '## Log',
    `- 2026-12-08T05:31:00Z — build — decision — baseline: ${SHA} first proof rc=${rc}`,
    `- 2026-12-08T05:31:10Z — build — decision — baseline: ${SHA} second proof rc=0`,
    '  continuation of the second baseline entry',
    '',
    '## Validation',
    '',
    options.tail ?? '',
  ].join('\n')
  writePlan(root, text)
  return text
}

describe('zstack-cli plan base', () => {
  test('writes the derived base and appends one Log decision in one atomic write', async () => {
    const root = repo()
    const before = seed(root)
    const r = await run(root)
    expect(r).toEqual({ code: EXIT.OK, out: `base: ${SHA} rc=1\n`, err: '' })
    const afterBuffer = readFileSync(planPath(root))
    const after = afterBuffer.toString('utf8')
    expect(after).toContain(`base: ${SHA} rc=1\n`)
    expect(after).toMatch(new RegExp(`- \\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z — plan — decision — base: none → ${SHA} rc=1 from 2 Log baseline line\\(s\\) \\(zstack-cli plan base\\)`))
    const logLine = after.match(/^- .*zstack-cli plan base\)$/m)?.[0]
    expect(logLine).toBeDefined()
    expect(after.indexOf('## Validation')).toBeGreaterThan(after.indexOf(logLine as string))
    expect(after.indexOf(logLine as string)).toBeGreaterThan(after.indexOf('continuation of the second baseline entry'))
    for (const fragment of ['# alpha', 'first proof', '## Validation']) expect(after).toContain(fragment)
    expect(after.length).toBe(before.length + (logLine as string).length + 1 + `base: ${SHA} rc=1\n`.length)
  })

  test('preserves body bytes around UTF-8 when appending the Log line', async () => {
    const root = repo()
    seed(root, { tail: 'unicode café — arrow →\n' })
    const beforeBuffer = readFileSync(planPath(root))
    expect((await run(root)).code).toBe(EXIT.OK)
    const afterBuffer = readFileSync(planPath(root))
    expect(afterBuffer.includes(Buffer.from('unicode café — arrow →\n', 'utf8'))).toBe(true)
    expect(afterBuffer.length).toBeGreaterThan(beforeBuffer.length)
  })

  test('refuses when the block already has a base and writes nothing', async () => {
    const root = repo()
    seed(root, { base: `base: ${OTHER} rc=0` })
    const before = readFileSync(planPath(root))
    const r = await run(root)
    expect(r.code).toBe(EXIT.REFUSED)
    expect(r.err).toStartWith('refused: base: ')
    expect(readFileSync(planPath(root))).toEqual(before)
  })

  test('refuses with no baseline line and writes nothing', async () => {
    const root = repo()
    writePlan(root, block() + '# alpha\n\n## Log\n- no baseline\n')
    const before = readFileSync(planPath(root))
    const r = await run(root)
    expect(r.code).toBe(EXIT.REFUSED)
    expect(r.err).toStartWith('refused: baseline: ')
    expect(readFileSync(planPath(root))).toEqual(before)
  })

  test('refuses when the derived rc is above 255', async () => {
    const root = repo()
    seed(root, { rc: 999 })
    const before = readFileSync(planPath(root))
    const r = await run(root)
    expect(r.code).toBe(EXIT.REFUSED)
    expect(r.err).toStartWith('refused: baseline: ')
    expect(readFileSync(planPath(root))).toEqual(before)
  })

  test('refuses a closed plan', async () => {
    const root = repo()
    writePlan(root, block().replace('p: build 1 output,unit,integration\tbun test\n', `p: build 1 output,unit,integration\tbun test\nclose: ${OTHER}\n`) + `## Log\n- baseline: ${SHA} x rc=1\n`)
    const before = readFileSync(planPath(root))
    const r = await run(root)
    expect(r.code).toBe(EXIT.REFUSED)
    expect(r.err).toStartWith('refused: close: ')
    expect(readFileSync(planPath(root))).toEqual(before)
  })
})
