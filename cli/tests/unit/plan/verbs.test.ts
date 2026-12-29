import { describe, expect, test } from 'bun:test'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseBlock } from '../../../src/plan/block'
import { planMigration } from '../../../src/plan/migrate'
import { runVerbWith, type VerbDeps } from '../../../src/plan/verbs'
import { planText, wantHash } from './contract-fixture'
import { EXIT, WRITING_VERBS, type PlanContext, type VerbName, type WritingVerb } from '../../../src/plan/types'

const HEAD = 'c0ffee'.padEnd(40, '0')
const ACTIVE = '.monows/plans/active'
const REFUSAL = /^refused: [^:\n]+: [^;\n]+; next: (zstack-cli|git|chmod) [^\n]+\n$/

function fakeDeps(rcs: Record<string, number> = {}): VerbDeps & { ran: string[] } {
  const ran: string[] = []
  return {
    ran,
    resolveHead: async () => HEAD,
    runProof: async (cmd) => {
      ran.push(cmd)
      return rcs[cmd] ?? 0
    },
  }
}

function repo(): string {
  const root = mkdtempSync(join(tmpdir(), 'zstack-cli-verbs-'))
  mkdirSync(join(root, '.git'))
  mkdirSync(join(root, ACTIVE), { recursive: true })
  return root
}

interface Run {
  code: number
  out: string
  err: string
}

async function run(root: string, verb: VerbName, args: string[], deps: VerbDeps = fakeDeps(), cwd = root): Promise<Run> {
  let out = ''
  let err = ''
  const ctx: PlanContext = { cwd, env: {}, stdout: (t) => (out += t), stderr: (t) => (err += t) }
  const code = await runVerbWith(verb, args, ctx, deps)
  return { code, out, err }
}

const plan = (root: string, slug = 'alpha'): string => join(root, ACTIVE, `${slug}.md`)
const bytes = (root: string, slug = 'alpha'): string => readFileSync(plan(root, slug), 'latin1')

const NEW_ARGS = (lane: string) => [
  'alpha', '--lane', lane,
  '--phase', 'build', '--classes', 'unit,output', '--proof', 'bun test', '--proof', 'true',
  '--phase', 'ship', '--after', 'build', '--classes', 'integration', '--proof', 'bash ci.sh',
]
const GATE = (phase: string, verdict = 'APPROVED', mode = 'full', judge = 'independent') => [
  phase, '--verdict', verdict, '--mode', mode, '--judge', judge, '--judge-model', 'claude-fable-5-2',
]

async function fresh(lane = 'high-risk'): Promise<string> {
  const root = repo()
  const r = await run(root, 'new', NEW_ARGS(lane))
  expect(r.code).toBe(EXIT.OK)
  return root
}

describe('new', () => {
  test('creates the plan: block with base from the proofs on HEAD, body "# <slug>"', async () => {
    const root = repo()
    const deps = fakeDeps({ 'bash ci.sh': 4 })
    const r = await run(root, 'new', NEW_ARGS('normal'), deps)
    expect(r).toEqual({ code: 0, out: 'base: c0ffee0 rc=4\n', err: '' })
    expect(deps.ran).toEqual(['bun test', 'true', 'bash ci.sh'])
    expect(bytes(root)).toBe(
      [
        '---', 'zhrn-plan: 1', 'lane: normal', `base: ${HEAD} rc=4`,
        'phase: build', 'phase: ship', 'after: ship build',
        'p: build 1 output,unit\tbun test\ttrue', 'p: ship 1 integration\tbash ci.sh',
        '---', '# alpha', '',
      ].join('\n'),
    )
  })
  test('prepends the block to a block-less plan, body bytes untouched', async () => {
    const root = repo()
    const body = '# alpha\n\n## Log\n- 2026 — café — ünïcode\n'
    writeFileSync(plan(root), body)
    expect((await run(root, 'new', NEW_ARGS('tiny'))).code).toBe(0)
    const after = readFileSync(plan(root))
    const parsed = parseBlock(after.toString('latin1'))
    expect(parsed.ok).toBe(true)
    if (parsed.ok) expect(after.subarray(parsed.end).equals(Buffer.from(body))).toBe(true)
  })
  test('refuses a plan that already has a block, file unchanged', async () => {
    const root = await fresh()
    const before = bytes(root)
    const r = await run(root, 'new', NEW_ARGS('tiny'))
    expect(r.code).toBe(EXIT.REFUSED)
    expect(r.err).toMatch(REFUSAL)
    expect(bytes(root)).toBe(before)
  })
  test('PLAN-SHAPE: a phase without a proof or classes is refused, nothing written', async () => {
    const root = repo()
    for (const args of [
      ['alpha', '--lane', 'normal', '--phase', 'build', '--classes', 'unit'],
      ['alpha', '--lane', 'normal', '--phase', 'build', '--proof', 'true'],
      ['alpha', '--lane', 'normal', '--phase', 'build', '--after', 'nope', '--classes', 'unit', '--proof', 'true'],
    ]) {
      const r = await run(root, 'new', args)
      expect(r.code).toBe(EXIT.REFUSED)
      expect(r.err).toMatch(REFUSAL)
    }
    expect(readdirSync(join(root, ACTIVE))).toEqual([])
  })
  test('R5: --classes accepts property, model and proof and writes them in canonical order', async () => {
    const root = repo()
    const r = await run(root, 'new', ['alpha', '--lane', 'normal', '--phase', 'build', '--classes', 'proof,unit,model,property,integration,output', '--proof', 'bun test'])
    expect(r.code).toBe(EXIT.OK)
    expect(bytes(root)).toContain('\np: build 1 output,unit,integration,property,model,proof\tbun test\n')
    const parsedBlock = parseBlock(bytes(root))
    expect(parsedBlock.ok).toBe(true)
  })
  test('R5: an unknown --classes value exits 2 and writes nothing', async () => {
    const root = repo()
    for (const classes of ['formal', 'unit,formal', 'model,', 'Model']) {
      const r = await run(root, 'new', ['alpha', '--lane', 'normal', '--phase', 'build', '--classes', classes, '--proof', 'bun test'])
      expect(r.code).toBe(EXIT.USAGE)
    }
    expect(readdirSync(join(root, ACTIVE))).toEqual([])
  })
  test('usage errors exit 2', async () => {
    const root = repo()
    expect((await run(root, 'new', ['alpha', '--phase', 'b', '--classes', 'unit', '--proof', 'x'])).code).toBe(EXIT.USAGE)
    expect((await run(root, 'new', ['alpha', '--lane', 'huge'])).code).toBe(EXIT.USAGE)
    expect((await run(root, 'new', ['alpha', '--lane', 'tiny', '--proof', 'x'])).code).toBe(EXIT.USAGE)
  })
})

/**
 * Asserts a block-appending write: exactly one line added directly above the closing
 * delimiter, no line removed or changed, body bytes identical, no temp file.
 */
function expectOneAppendedLine(before: string, after: string): string {
  const pb = parseBlock(before)
  const pa = parseBlock(after)
  expect(pb.ok && pa.ok).toBe(true)
  if (!pb.ok || !pa.ok) return ''
  expect(after.slice(pa.end)).toBe(before.slice(pb.end))
  const b = before.slice(0, pb.end).split('\n')
  const a = after.slice(0, pa.end).split('\n')
  expect(a.length).toBe(b.length + 1)
  const k = b.length - 2 // index of the closing ---
  expect(a.slice(0, k)).toEqual(b.slice(0, k))
  expect(a.slice(k + 1)).toEqual(b.slice(k))
  return a[k] as string
}

// For each writing verb: a plan state where it is valid, the argv, and the transition it must write.
const WRITES: Record<WritingVerb, { setup: (root: string) => Promise<void>; args: string[]; line: RegExp }> = {
  gate: { setup: async () => {}, args: GATE('build'), line: new RegExp(`^v: build 1 APPROVED full independent claude-fable-5-2 ${HEAD} [0-9a-f]{12}$`) },
  amend: { setup: async () => {}, args: ['ship', '--classes', 'unit', '--proof', 'bash ci.sh --all'], line: /^p: ship 2 unit\tbash ci\.sh --all$/ },
  block: { setup: async () => {}, args: ['ship'], line: /^v: ship 1 BLOCKED - - - - -$/ },
  unblock: {
    setup: async (root) => void (await run(root, 'block', ['ship'])),
    args: ['ship'],
    line: /^v: ship 2 UNBLOCKED - - - - -$/,
  },
  close: {
    setup: async (root) => {
      await run(root, 'gate', GATE('build'))
      await run(root, 'gate', GATE('ship'))
    },
    args: [],
    line: new RegExp(`^close: ${HEAD}$`),
  },
  // No setup: a plan with every phase open is what abandon is for.
  abandon: { setup: async () => {}, args: ['--reason', 'owner dropped it'], line: new RegExp(`^abandon: ${HEAD}\towner dropped it$`) },
  base: {
    setup: async (root) => {
      const text = bytes(root).replace(`base: ${HEAD} rc=0\n`, '')
      writeFileSync(plan(root), text + `## Log\n- 2026-12-08T00:00:00Z - build - decision - baseline: ${HEAD} test rc=1\n`, 'latin1')
    },
    args: [],
    line: new RegExp(`^base: ${HEAD} rc=1$`),
  },
  log: {
    setup: async (root) => void writeFileSync(plan(root), bytes(root) + '## Log\n- 2026-12-08T00:00:00Z - build - start - go\n\n## Validation\n', 'latin1'),
    args: ['build/t1', 'done', 'bun', 'test', 'green'],
    line: /^- \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z — build\/t1 — done — bun test green$/,
  },
  // The one verb that writes three lines: the two of the contract and its first answer.
  lock: {
    setup: async (root) => writeFileSync(plan(root), planText(['lane: normal'])),
    args: ['--until', 'live', '--decides', 'owner', '--accepts', 'client', '--by', 'owner', '--confirm', wantHash()],
    line: /^$/,
  },
  answer: {
    setup: async (root) => writeFileSync(plan(root), planText(['lane: normal', 'until: live', 'roles: owner client'])),
    args: ['goal', 'yes', '--by', 'owner', '--confirm', wantHash()],
    line: new RegExp(`^a: goal 1 yes owner ${HEAD} ${wantHash()}$`),
  },
}

describe('each writing verb makes exactly one locked transition (R5)', () => {
  test('the table covers WRITING_VERBS', () => {
    expect(Object.keys(WRITES).sort()).toEqual([...WRITING_VERBS].sort())
  })
  for (const verb of WRITING_VERBS) {
    test(verb, async () => {
      const root = await fresh()
      writeFileSync(plan(root), bytes(root) + 'body keeps its bytes\n', 'latin1')
      const w = WRITES[verb]
      await w.setup(root)
      const before = bytes(root)
      const r = await run(root, verb, w.args)
      if (verb === 'base') {
        expect(r).toEqual({ code: 0, out: `base: ${HEAD} rc=1\n`, err: '' })
        expect(bytes(root)).toContain(`base: ${HEAD} rc=1\n`)
        expect(bytes(root)).toContain('(zstack-cli plan base)')
        expect(bytes(root)).toContain('body keeps its bytes\n')
      } else if (verb === 'log') {
        // The block is untouched; one line lands right after the last Log line, before the next section.
        expect(r).toEqual({ code: 0, out: '', err: '' })
        const b = before.split('\n')
        const a = readFileSync(plan(root), 'utf8').split('\n')
        const k = b.indexOf('- 2026-12-08T00:00:00Z - build - start - go') + 1
        expect(k).toBeGreaterThan(0)
        expect(a.length).toBe(b.length + 1)
        expect(a.slice(0, k)).toEqual(b.slice(0, k))
        expect(a.slice(k + 1)).toEqual(b.slice(k))
        expect(a[k]).toMatch(w.line)
      } else if (verb === 'lock') {
        expect(r).toEqual({ code: 0, out: '', err: '' })
        expect(bytes(root)).toBe(planText(['lane: normal', 'until: live', 'roles: owner client', `a: goal 1 yes owner ${HEAD} ${wantHash()}`]))
      } else {
        expect(r).toEqual({ code: 0, out: '', err: '' })
        expect(expectOneAppendedLine(before, bytes(root))).toMatch(w.line)
      }
      expect(readdirSync(join(root, ACTIVE))).toEqual(['alpha.md'])
    })
  }
})

async function expectRefused(root: string, verb: VerbName, args: string[], field: string): Promise<void> {
  const before = bytes(root)
  const r = await run(root, verb, args)
  expect(r.code).toBe(EXIT.REFUSED)
  expect(r.out).toBe('')
  expect(r.err).toMatch(REFUSAL)
  expect(r.err.startsWith(`refused: ${field}: `)).toBe(true)
  expect(Math.ceil(r.err.length / 4)).toBeLessThanOrEqual(40)
  expect(bytes(root)).toBe(before)
  // The suggested next command must be runnable: not a usage error (exit 2).
  const next = r.err.slice(r.err.indexOf('; next: ') + 8).trim()
  if (next.startsWith('zstack-cli plan ') && !next.includes('<') && !next.includes('...')) {
    const [nv, ...nargs] = next.slice('zstack-cli plan '.length).split(' ')
    const probe = await run(root, nv as VerbName, nargs)
    expect(probe.code).not.toBe(EXIT.USAGE)
  }
}

describe('refusals leave the file byte-identical (R6)', () => {
  test('a writing verb refuses an unwritable plan naming field, rule and next', async () => {
    expect.hasAssertions()
    const root = await fresh()
    const dir = join(root, ACTIVE)
    const before = bytes(root)
    const check = async (verb: VerbName, args: string[]) => {
      const r = await run(root, verb, args)
      expect(r.code).toBe(EXIT.REFUSED)
      expect(r.out).toBe('')
      expect(r.err).toMatch(REFUSAL)
      expect(r.err).toStartWith('refused: plan: ')
      expect(r.err).toContain('; next: chmod u+w ')
      expect(Math.ceil(Buffer.byteLength(r.err) / 4)).toBeLessThanOrEqual(40)
      return r.err
    }
    try {
      chmodSync(dir, 0o555) // no lock, no temp file
      for (const verb of WRITING_VERBS) await check(verb, WRITES[verb].args)
      expect(await check('new', ['beta', '--lane', 'tiny', '--phase', 'a', '--classes', 'unit', '--proof', 'true'])).toContain(`chmod u+w ${ACTIVE}\n`)
      chmodSync(dir, 0o755)
      chmodSync(plan(root), 0o444) // the plan itself is read-only
      expect(await check('block', ['ship'])).toContain(`chmod u+w ${ACTIVE}/alpha.md\n`)
    } finally {
      chmodSync(dir, 0o755)
      chmodSync(plan(root), 0o644)
    }
    expect(bytes(root)).toBe(before)
    expect(readdirSync(dir)).toEqual(['alpha.md'])
  })
  test('gate: unknown phase', async () => {
    expect.hasAssertions()
    await expectRefused(await fresh(), 'gate', GATE('nope'), 'phase')
  })
  test('gate honours after:', async () => {
    expect.hasAssertions()
    await expectRefused(await fresh(), 'gate', GATE('ship'), 'after')
  })
  test('gate: after: is not met by REQUEST_CHANGES', async () => {
    expect.hasAssertions()
    const root = await fresh()
    await run(root, 'gate', GATE('build', 'REQUEST_CHANGES'))
    await expectRefused(root, 'gate', GATE('ship'), 'after')
  })
  test('gate: after: is met by APPROVE_WITH_REQUESTS', async () => {
    expect.hasAssertions()
    const root = await fresh()
    await run(root, 'gate', GATE('build', 'APPROVE_WITH_REQUESTS'))
    expect((await run(root, 'gate', GATE('ship'))).code).toBe(0)
  })
  test('gate: blocked phase', async () => {
    expect.hasAssertions()
    const root = await fresh()
    await run(root, 'block', ['build'])
    await expectRefused(root, 'gate', GATE('build'), 'verdict')
  })
  test('gate: no base line', async () => {
    expect.hasAssertions()
    const root = repo()
    writeFileSync(plan(root), '---\nzhrn-plan: 1\nlane: tiny\nphase: a\np: a 1 output\ttrue\n---\n')
    await expectRefused(root, 'gate', GATE('a'), 'base')
  })
  test('block twice, unblock when not blocked', async () => {
    expect.hasAssertions()
    const root = await fresh()
    await expectRefused(root, 'unblock', ['build'], 'verdict')
    await run(root, 'block', ['build'])
    await expectRefused(root, 'block', ['build'], 'verdict')
  })
  test('amend with the same proof set', async () => {
    expect.hasAssertions()
    await expectRefused(await fresh(), 'amend', ['ship', '--classes', 'integration', '--proof', 'bash ci.sh'], 'proof')
  })
  test('close: a phase without an approvable v line', async () => {
    expect.hasAssertions()
    const root = await fresh()
    await run(root, 'gate', GATE('build'))
    await expectRefused(root, 'close', [], 'verdict')
  })
  test('close: an approval made stale by amend', async () => {
    expect.hasAssertions()
    const root = await fresh()
    await run(root, 'gate', GATE('build'))
    await run(root, 'gate', GATE('ship'))
    await run(root, 'amend', ['build', '--classes', 'unit', '--proof', 'bun test --all'])
    await expectRefused(root, 'close', [], 'proof_hash')
  })
  test('close high-risk: same-session judge refused (Q16)', async () => {
    expect.hasAssertions()
    const root = await fresh('high-risk')
    await run(root, 'gate', GATE('build'))
    await expectRefused(root, 'gate', GATE('ship', 'APPROVED', 'full', 'same-session'), '--judge')
    await run(root, 'gate', GATE('ship'))
    const path = join(root, '.monows/plans/active/alpha.md')
    writeFileSync(path, readFileSync(path, 'latin1').replace(/^(v: ship 1 APPROVED full) independent/m, '$1 same-session'), 'latin1')
    await expectRefused(root, 'close', [], 'judge')
  })
  test('close high-risk: mode gate refused', async () => {
    expect.hasAssertions()
    const root = await fresh('high-risk')
    await run(root, 'gate', GATE('build', 'APPROVED', 'gate'))
    await run(root, 'gate', GATE('ship'))
    await expectRefused(root, 'close', [], 'judge')
  })
  test('close normal: same-session gate allowed, bounded refused', async () => {
    expect.hasAssertions()
    const root = await fresh('normal')
    await run(root, 'gate', GATE('build', 'APPROVED', 'gate', 'same-session'))
    await run(root, 'gate', GATE('ship', 'APPROVED', 'bounded', 'same-session'))
    await expectRefused(root, 'close', [], 'mode')
    await run(root, 'gate', GATE('ship', 'APPROVE_WITH_REQUESTS', 'gate', 'same-session'))
    expect((await run(root, 'close', [])).code).toBe(0)
  })
  test('close tiny: any approvable line', async () => {
    expect.hasAssertions()
    const root = await fresh('tiny')
    await run(root, 'gate', GATE('build', 'APPROVED', 'bounded', 'same-session'))
    await run(root, 'gate', GATE('ship', 'APPROVED', 'bounded', 'same-session'))
    expect((await run(root, 'close', [])).code).toBe(0)
  })
  test('log: no ## Log section', async () => {
    expect.hasAssertions()
    await expectRefused(await fresh(), 'log', ['build', 'start', 'go'], 'log')
  })
  test('log and base: a plan with two ## Log sections is refused, the file unchanged (two-logs)', async () => {
    expect.hasAssertions()
    const root = await fresh()
    writeFileSync(plan(root), bytes(root) + '## Log\n- x - plan - start - go\n\n## Notes\n\n## Log\n- y\n', 'latin1')
    await expectRefused(root, 'log', ['build', 'start', 'go'], 'log')
    expect((await run(root, 'log', ['build', 'start', 'go'])).err).toContain('second at line ')
    const noBase = await fresh()
    const text = bytes(noBase).replace(`base: ${HEAD} rc=0\n`, '')
    writeFileSync(plan(noBase), text + `## Log\n- 2026-12-08T00:00:00Z - build - decision - baseline: ${HEAD} test rc=1\n\n## Notes\n\n## Log\n- y\n`, 'latin1')
    await expectRefused(noBase, 'base', [], 'log')
  })
  test('log: unknown phase', async () => {
    expect.hasAssertions()
    const root = await fresh()
    writeFileSync(plan(root), bytes(root) + '## Log\n- x - plan - start - go\n', 'latin1')
    await expectRefused(root, 'log', ['nope', 'start', 'go'], 'phase')
    await expectRefused(root, 'log', ['nope/t1', 'start', 'go'], 'phase')
  })
  test('log: plan is a phase; a one-line Log without a trailing newline gets one', async () => {
    const root = await fresh()
    writeFileSync(plan(root), bytes(root) + '## Log\n- x - plan - start - go', 'latin1')
    expect((await run(root, 'log', ['plan', 'decision', 'keep', 'it'])).code).toBe(0)
    expect(readFileSync(plan(root), 'utf8')).toMatch(/\n## Log\n- x - plan - start - go\n- \S+Z — plan — decision — keep it\n$/)
  })
  test('log: the first entry under an empty ## Log lands right after the heading', async () => {
    const root = await fresh()
    writeFileSync(plan(root), bytes(root) + '## Log\n\n## Validation\n', 'latin1')
    expect((await run(root, 'log', ['plan', 'decision', 'first'])).code).toBe(0)
    expect(readFileSync(plan(root), 'utf8')).toMatch(/\n## Log\n- \S+Z — plan — decision — first\n\n## Validation\n$/)
  })
  test('log: usage errors exit 2, file unchanged', async () => {
    const root = await fresh()
    writeFileSync(plan(root), bytes(root) + '## Log\n- x - plan - start - go\n', 'latin1')
    const before = bytes(root)
    for (const args of [[], ['build'], ['build', 'start'], ['build', 'finished', 'x'], ['build', 'done', 'two\nlines'], ['build', 'done', 'cr\r'], ['build', 'done', ' '], ['build/', 'done', 'x'], ['build/a b', 'done', 'x'], ['build/a—b', 'done', 'x']]) {
      expect([args, (await run(root, 'log', args)).code]).toEqual([args, EXIT.USAGE])
    }
    expect(bytes(root)).toBe(before)
  })
  test('every writing verb refuses on a closed plan', async () => {
    expect.hasAssertions()
    const root = await fresh()
    await run(root, 'gate', GATE('build'))
    await run(root, 'gate', GATE('ship'))
    expect((await run(root, 'close', [])).code).toBe(0)
    for (const verb of WRITING_VERBS) await expectRefused(root, verb, WRITES[verb].args, 'close')
  })
  test('every writing verb refuses on an abandoned plan', async () => {
    expect.hasAssertions()
    const root = await fresh()
    expect((await run(root, 'abandon', ['--reason', 'owner dropped it'])).code).toBe(0)
    for (const verb of WRITING_VERBS) await expectRefused(root, verb, WRITES[verb].args, 'abandon')
  })
  test('abandon: HEAD that does not resolve', async () => {
    expect.hasAssertions()
    const root = await fresh()
    const before = bytes(root)
    const r = await run(root, 'abandon', ['--reason', 'x'], { ...fakeDeps(), resolveHead: async () => null })
    expect([r.code, r.out, bytes(root)]).toEqual([EXIT.REFUSED, '', before])
    expect(r.err).toMatch(REFUSAL)
  })
  test('abandon: a reason the block cannot hold is a usage error, nothing written', async () => {
    const root = await fresh()
    const before = bytes(root)
    for (const reason of ['', ' ', ' x', 'x ', 'a\tb', 'a\nb', 'bỏ dở']) {
      const r = await run(root, 'abandon', ['--reason', reason])
      expect([reason, r.code]).toEqual([reason, EXIT.USAGE])
      expect(r.err).toContain('--reason')
    }
    expect(bytes(root)).toBe(before)
  })
  test('old-shape plan: refused with migrate as next', async () => {
    expect.hasAssertions()
    const root = repo()
    writeFileSync(plan(root), '---\nstatus: active\nlane: normal\n---\n# alpha\n')
    await expectRefused(root, 'next', [], 'zhrn-plan')
  })
  test('malformed block: refused naming the field', async () => {
    expect.hasAssertions()
    const root = repo()
    writeFileSync(plan(root), '---\nzhrn-plan: 1\nlane: huge\n---\n')
    await expectRefused(root, 'status', [], 'lane')
  })
})

describe('next (R3: <= 40 tokens) and status', () => {
  test('walks a plan from new to close', async () => {
    const root = await fresh()
    const seen: string[] = []
    const next = async (): Promise<string> => {
      const r = await run(root, 'next', [])
      expect(r.code).toBe(0)
      expect(r.out.split('\n')).toHaveLength(2)
      expect(Math.ceil(Buffer.byteLength(r.out) / 4)).toBeLessThanOrEqual(40)
      seen.push(r.out)
      return r.out
    }
    expect(await next()).toBe('build open; next: zstack-cli plan gate build --verdict APPROVED --mode full --judge independent --judge-model <id>\n')
    await run(root, 'block', ['build'])
    expect(await next()).toBe('build BLOCKED; next: zstack-cli plan unblock build\n')
    await run(root, 'unblock', ['build'])
    await run(root, 'gate', GATE('build', 'REQUEST_CHANGES'))
    expect(await next()).toStartWith('build changes; next: zstack-cli plan gate build ')
    await run(root, 'gate', GATE('build'))
    expect(await next()).toStartWith('ship open; next: zstack-cli plan gate ship ')
    await run(root, 'gate', GATE('ship'))
    await run(root, 'amend', ['ship', '--classes', 'unit', '--proof', 'x'])
    expect(await next()).toStartWith('ship stale; next: zstack-cli plan gate ship ')
    await run(root, 'gate', GATE('ship'))
    expect(await next()).toBe('all phases done; next: zstack-cli plan close\n')
    await run(root, 'close', [])
    expect(await next()).toBe('closed c0ffee0; next: none\n')
  })
  test('an abandoned plan says abandoned, never closed, and has no next command', async () => {
    const root = await fresh()
    await run(root, 'block', ['build'])
    await run(root, 'abandon', ['--reason', 'owner dropped it'])
    expect((await run(root, 'next', [])).out).toBe('abandoned c0ffee0; next: none\n')
    const status = (await run(root, 'status', [])).out
    expect(status).toContain('build blocked p1 v1\n')
    expect(status).toEndWith('\nabandoned c0ffee0: owner dropped it\n')
    expect(status).not.toContain('closed')
  })
  test('a gate below the lane close rule is not done for next (agrees with close)', async () => {
    const root = await fresh('high-risk')
    await run(root, 'gate', GATE('build', 'APPROVED', 'gate'))
    await run(root, 'gate', GATE('ship'))
    const r = await run(root, 'next', [])
    expect(r.out).toBe('build lane; next: zstack-cli plan gate build --verdict APPROVED --mode full --judge independent --judge-model <id>\n')
    expect((await run(root, 'close', [])).code).toBe(EXIT.REFUSED)
    const n = await fresh('normal')
    await run(n, 'gate', GATE('build', 'APPROVED', 'bounded', 'same-session'))
    expect((await run(n, 'next', [])).out).toStartWith('build lane, ship open; next: zstack-cli plan gate build ')
  })
  /** A plan of the given phases (name, or [name, after]) as new leaves it. */
  async function parallel(...phases: (string | [string, string])[]): Promise<string> {
    const root = repo()
    const flags = phases.flatMap((ph) => (typeof ph === 'string' ? ['--phase', ph] : ['--phase', ph[0], '--after', ph[1]]).concat('--classes', 'unit', '--proof', 'true'))
    expect((await run(root, 'new', ['alpha', '--lane', 'normal', ...flags])).code).toBe(EXIT.OK)
    return root
  }
  const next = async (root: string): Promise<string> => (await run(root, 'next', [])).out
  const gateLine = (phase: string): string => `; next: zstack-cli plan gate ${phase} --verdict APPROVED --mode gate --judge same-session --judge-model <id>\n`
  test('R12: lists every phase that can run now, each with its state, and the command for the first', async () => {
    const root = await parallel('build', 'docs', ['ship', 'build'], 'site')
    expect(await next(root)).toBe('build open, docs open, site open' + gateLine('build'))
    await run(root, 'gate', GATE('docs', 'REQUEST_CHANGES', 'gate', 'same-session'))
    await run(root, 'gate', GATE('site', 'APPROVED', 'gate', 'same-session'))
    await run(root, 'amend', ['site', '--classes', 'unit', '--proof', 'x'])
    expect(await next(root)).toBe('build open, docs changes, site stale' + gateLine('build'))
    await run(root, 'gate', GATE('build', 'APPROVED', 'gate', 'same-session'))
    expect(await next(root)).toBe('docs changes, ship open, site stale' + gateLine('docs'))
    // Each phase the line lists takes a gate now.
    for (const phase of ['docs', 'ship', 'site']) expect((await run(root, 'gate', GATE(phase, 'APPROVED', 'gate', 'same-session'))).code).toBe(EXIT.OK)
    expect(await next(root)).toBe('all phases done; next: zstack-cli plan close\n')
  })
  test('R12: a blocked phase hides none that can run, and is named only when nothing else can', async () => {
    const root = await parallel('build', 'docs', ['ship', 'build'])
    await run(root, 'block', ['build'])
    expect(await next(root)).toBe('docs open' + gateLine('docs'))
    await run(root, 'gate', GATE('docs', 'APPROVED', 'gate', 'same-session'))
    expect(await next(root)).toBe('build BLOCKED; next: zstack-cli plan unblock build\n')
    await run(root, 'unblock', ['build'])
    expect(await next(root)).toBe('build open' + gateLine('build'))
  })
  test('R12: phases that do not fit in 40 tokens are counted, never cut', async () => {
    const names = Array.from({ length: 30 }, (_, i) => `phase-${i + 10}`)
    const line = await next(await parallel(...names))
    expect(line).toBe('phase-10 open, phase-11 open, +28 more' + gateLine('phase-10'))
    expect(Buffer.byteLength(line)).toBeLessThanOrEqual(160)
    // A third name would pass the limit.
    expect(Buffer.byteLength(line) + 'phase-12 open, '.length).toBeGreaterThan(160)
  })
  test('next stays <= 40 tokens with the longest corpus slug and --plan', async () => {
    const root = repo()
    const slug = 'post-cutover-hardening'
    const args = [slug, '--lane', 'high-risk', '--phase', 'merge-migrate', '--classes', 'unit', '--proof', 'true']
    expect((await run(root, 'new', args)).code).toBe(0)
    writeFileSync(plan(root, 'zhrn-plan-state'), bytes(root, slug))
    const g = ['merge-migrate', '--verdict', 'REQUEST_CHANGES', '--mode', 'full', '--judge', 'independent', '--judge-model', 'claude-fable-5-2', '--plan', slug]
    for (const step of [null, g]) {
      if (step) expect((await run(root, 'gate', step)).code).toBe(0)
      const r = await run(root, 'next', ['--plan', slug])
      expect(Math.ceil(Buffer.byteLength(r.out) / 4)).toBeLessThanOrEqual(40)
    }
  })
  test('normal lane suggests a same-session gate', async () => {
    const r = await run(await fresh('normal'), 'next', [])
    expect(r.out).toContain('--mode gate --judge same-session')
  })
  test('status lists every phase', async () => {
    const root = await fresh()
    await run(root, 'gate', GATE('build'))
    const r = await run(root, 'status', [])
    expect(r).toEqual({ code: 0, err: '', out: 'plan alpha lane high-risk base c0ffee0 rc=0\nbuild done p1 v1\nship open p1 v0 after build\n' })
  })
  test('next and status read only the block: a body that is not text is fine', async () => {
    const root = await fresh()
    writeFileSync(plan(root), Buffer.concat([readFileSync(plan(root)), Buffer.from([0xff, 0x00, 0xfe, 0x0a])]))
    expect((await run(root, 'next', [])).code).toBe(0)
  })
})

describe('--plan selection (R15)', () => {
  test('required only when more than one plan is active, and echoed in next', async () => {
    const root = await fresh()
    expect((await run(root, 'next', [])).code).toBe(0)
    writeFileSync(plan(root, 'beta'), bytes(root))
    const r = await run(root, 'next', [])
    expect(r.code).toBe(EXIT.REFUSED)
    expect(r.err).toBe('refused: --plan: 2 plans are active (alpha, beta); next: zstack-cli plan status --plan alpha\n')
    const before = bytes(root, 'beta')
    expect((await run(root, 'gate', [...GATE('build'), '--plan', 'alpha'])).code).toBe(0)
    expect(bytes(root, 'beta')).toBe(before)
    expect((await run(root, 'next', ['--plan', 'alpha'])).out).toEndWith(' --plan alpha\n')
  })
  test('unknown --plan is refused', async () => {
    const r = await run(await fresh(), 'status', ['--plan', 'zeta'])
    expect(r.code).toBe(EXIT.REFUSED)
    expect(r.err).toMatch(REFUSAL)
  })
})

describe('usage', () => {
  test('bad enum, missing flag, extra argument exit 2 and write nothing', async () => {
    const root = await fresh()
    const before = bytes(root)
    for (const [verb, args] of [
      ['gate', ['build', '--verdict', 'BLOCKED', '--mode', 'full', '--judge', 'independent', '--judge-model', 'm']],
      ['gate', ['build', '--verdict', 'APPROVED', '--mode', 'full', '--judge', 'independent']],
      ['gate', [...GATE('build'), '--sha', 'HEAD']],
      ['close', ['now']],
      ['abandon', []],
      ['abandon', ['--reason']],
      ['abandon', ['build', '--reason', 'x']],
      ['abandon', ['--reason', 'x', '--reason', 'y']],
      ['next', ['x']],
      ['amend', ['build', '--proof', 'x']],
    ] as [VerbName, string[]][]) {
      const r = await run(root, verb, args)
      expect(r.code).toBe(EXIT.USAGE)
      expect(r.err).toStartWith('usage: ')
    }
    expect(bytes(root)).toBe(before)
  })
  test('R5: amend --classes accepts property, model and proof in canonical order', async () => {
    const root = await fresh()
    const r = await run(root, 'amend', ['ship', '--classes', 'model,integration,proof', '--proof', 'bash ci.sh --formal'])
    expect(r.code).toBe(EXIT.OK)
    expect(bytes(root)).toContain('\np: ship 2 integration,model,proof\tbash ci.sh --formal\n')
    expect(parseBlock(bytes(root)).ok).toBe(true)
  })
  test('R5: amend with an unknown --classes value exits 2 and writes nothing', async () => {
    const root = await fresh()
    const before = bytes(root)
    expect((await run(root, 'amend', ['ship', '--classes', 'model,formal', '--proof', 'bash ci.sh'])).code).toBe(EXIT.USAGE)
    expect(bytes(root)).toBe(before)
  })
  test('values the block grammar cannot hold exit 2 and write nothing', async () => {
    const root = await fresh()
    const before = bytes(root)
    expect((await run(root, 'gate', ['build', '--verdict', 'APPROVED', '--mode', 'full', '--judge', 'independent', '--judge-model', 'a b'])).code).toBe(EXIT.USAGE)
    expect((await run(root, 'amend', ['build', '--classes', 'unit', '--proof', ' x'])).code).toBe(EXIT.USAGE)
    expect(bytes(root)).toBe(before)
    const empty = repo()
    expect((await run(empty, 'new', ['alpha', '--lane', 'tiny', '--phase', 'Bad Name', '--classes', 'unit', '--proof', 'x'])).code).toBe(EXIT.USAGE)
    expect(readdirSync(join(empty, ACTIVE))).toEqual([])
  })
  test('gate --sha overrides HEAD', async () => {
    const root = await fresh()
    const sha = 'b'.repeat(40)
    await run(root, 'gate', [...GATE('build'), '--sha', sha])
    expect(bytes(root)).toContain(`claude-fable-5-2 ${sha} `)
  })
})

describe('outside a repository', () => {
  test('exit 3 (git error), nothing written', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'zstack-cli-norepo-'))
    expect((await run(dir, 'next', [])).code).toBe(EXIT.INTERNAL)
    expect((await run(dir, 'new', ['alpha', '--lane', 'tiny', '--phase', 'a', '--classes', 'unit', '--proof', 'true'])).code).toBe(EXIT.INTERNAL)
    expect(readdirSync(dir)).toEqual([])
  })
})

describe('migrate seam', () => {
  test('without migrate.ts wired in: exit 3', async () => {
    const r = await run(await fresh(), 'migrate', [])
    expect(r.code).toBe(EXIT.INTERNAL)
  })
  test('with a migrate function: the selected plan is rewritten', async () => {
    const root = repo()
    const old = '# old\n- 2026-12-05T07:10:45Z — measure — start\n'
    writeFileSync(plan(root), old)
    let seen = ''
    const r = await run(root, 'migrate', [], { ...fakeDeps(), migrate: (t) => ((seen = t), { text: `X${t}`, issues: [] }) })
    expect(r.code).toBe(0)
    expect(seen).toBe(old) // decoded as UTF-8, so " — " matches
    expect(readFileSync(plan(root), 'utf8')).toBe(`X${old}`)
  })
})

describe('default deps against real git', () => {
  test('new runs the proofs on HEAD: base is HEAD and the highest rc', async () => {
    const root = mkdtempSync(join(tmpdir(), 'zstack-cli-verbs-git-'))
    // Strip GIT_* so a run from inside a git hook cannot touch the outer repository.
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')))
    const git = (...a: string[]) => Bun.spawnSync(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: root, env, stdout: 'pipe' })
    git('init', '-q')
    git('commit', '-q', '--allow-empty', '-m', 'init')
    const head = git('rev-parse', 'HEAD').stdout.toString().trim()
    const { defaultDeps } = await import('../../../src/plan/verbs')
    let out = ''
    let err = ''
    const ctx: PlanContext = { cwd: root, env, stdout: (t) => (out += t), stderr: (t) => (err += t) }
    const saved = { ...process.env }
    for (const k of Object.keys(process.env)) if (k.startsWith('GIT_')) delete process.env[k]
    let code: number
    try {
      code = await runVerbWith('new', ['alpha', '--lane', 'tiny', '--phase', 'a', '--classes', 'output', '--proof', 'test -d .git', '--proof', 'exit 3'], ctx, defaultDeps)
    } finally {
      Object.assign(process.env, saved)
    }
    const r = { code, out, err }
    expect(r.code).toBe(0)
    expect(bytes(root)).toContain(`base: ${head} rc=3\n`)
  })
})

// ── Judge CORE findings (R12, R6, R3, lock) ───────────────────────────────

const OLD_SHAPE = `---
status: active
lane: tiny
---
# demo

## Phases and Verification

- phase_slug: \`one\`
  status: planned
  - goal: R1 | depends_on: none
  - phase check: \`bash a.sh\`

## Log

## Validation

`

describe('migrate (real migrate.ts)', () => {
  const deps = (): VerbDeps => ({ ...fakeDeps(), migrate: planMigration })
  test('R12: non-UTF-8 body bytes survive byte for byte', async () => {
    const root = repo()
    const old = Buffer.concat([Buffer.from(OLD_SHAPE, 'utf8'), Buffer.from([0xff, 0xfe, 0x0a, 0xc3, 0x28, 0x0a])])
    writeFileSync(plan(root), old)
    const r = await run(root, 'migrate', [], deps())
    expect(r.code).toBe(0)
    const after = readFileSync(plan(root))
    const parsed = parseBlock(after.toString('latin1'))
    expect(parsed.ok).toBe(true)
    if (parsed.ok) expect(after.subarray(parsed.end).equals(old)).toBe(true)
  })
  test('R6: an already-migrated plan is refused with zstack-cli plan next, file unchanged', async () => {
    const root = await fresh()
    const before = bytes(root)
    const r = await run(root, 'migrate', [], deps())
    expect(r.code).toBe(EXIT.REFUSED)
    expect(r.err).toMatch(REFUSAL)
    expect(r.err).toEndWith('; next: zstack-cli plan next\n')
    expect(bytes(root)).toBe(before)
  })
  test('R6: an unmigratable plan with a phase is refused with migrate as next, after the fix', async () => {
    const root = repo()
    writeFileSync(plan(root), OLD_SHAPE.replace('lane: tiny\n', ''))
    const r = await run(root, 'migrate', [], deps())
    expect(r.code).toBe(EXIT.REFUSED)
    expect(r.err).toMatch(REFUSAL)
    expect(r.err).toEndWith('; next: zstack-cli plan migrate --plan alpha\n')
    expect(Math.ceil(Buffer.byteLength(r.err) / 4)).toBeLessThanOrEqual(40)
  })
  test('the migrate report goes to stderr, rc 0', async () => {
    const root = repo()
    writeFileSync(plan(root), OLD_SHAPE)
    const r = await run(root, 'migrate', [], deps())
    expect(r.code).toBe(0)
    expect(r.err).toContain('no baseline: line in ## Log; base left out')
  })
})

describe('writers serialise through a lock', () => {
  const PHASES = Array.from({ length: 12 }, (_, i) => `p${i}`)
  async function twelve(): Promise<string> {
    const root = repo()
    const args = ['alpha', '--lane', 'tiny', ...PHASES.flatMap((ph) => ['--phase', ph, '--classes', 'unit', '--proof', 'true'])]
    expect((await run(root, 'new', args)).code).toBe(0)
    return root
  }
  test('parallel gates: every rc-0 line is in the file, no lock left behind', async () => {
    const root = await twelve()
    // resolveHead yields between read and write, so unlocked writers interleave.
    const slow: VerbDeps = { ...fakeDeps(), resolveHead: async () => (await Bun.sleep(5 + Math.random() * 20), HEAD) }
    const results = await Promise.all(PHASES.map((ph) => run(root, 'gate', [...GATE(ph)], slow)))
    const text = bytes(root)
    for (const [i, r] of results.entries()) {
      if (r.code === 0) expect(text).toContain(`v: p${i} 1 APPROVED `)
      else expect(r.err).toMatch(REFUSAL)
    }
    expect(results.filter((r) => r.code === 0).length).toBe(12)
    expect(readdirSync(join(root, ACTIVE))).toEqual(['alpha.md'])
  })
  test('parallel processes: every rc-0 line is in the file', async () => {
    const root = await twelve()
    const entry = join(import.meta.dir, '../../../src/plan/verbs.ts')
    const script = `const { runVerbWith, defaultDeps } = await import(${JSON.stringify(entry)}); const ph = process.argv.at(-1); let err = ''; const code = await runVerbWith('block', [ph], { cwd: process.cwd(), env: {}, stdout: () => {}, stderr: (t) => (err += t) }, defaultDeps); process.stderr.write(err); process.exit(code)`
    const procs = PHASES.map((ph) => Bun.spawn(['bun', '-e', script, ph], { cwd: root, stdout: 'ignore', stderr: 'pipe' }))
    const codes = await Promise.all(procs.map((p) => p.exited))
    const text = bytes(root)
    for (const [i, code] of codes.entries()) if (code === 0) expect(text).toContain(`v: p${i} 1 BLOCKED `)
    expect(codes.filter((c) => c === 0).length).toBe(12)
    expect(readdirSync(join(root, ACTIVE))).toEqual(['alpha.md'])
  })
  test('a lock held by a live process refuses after the wait, file unchanged', async () => {
    const root = await fresh()
    const lock = join(root, ACTIVE, '.alpha.md.lock')
    writeFileSync(lock, `${process.pid}\n`)
    const before = bytes(root)
    const r = await run(root, 'block', ['ship'], { ...fakeDeps(), lockWaitMs: 50 })
    expect(r.code).toBe(EXIT.REFUSED)
    expect(r.err).toMatch(REFUSAL)
    expect(r.err).toStartWith('refused: lock: ')
    expect(bytes(root)).toBe(before)
    expect(readFileSync(lock, 'latin1')).toBe(`${process.pid}\n`)
  })
  test('parallel processes behind a dead-pid lock: one takeover, every rc-0 line kept', async () => {
    const root = await twelve()
    writeFileSync(join(root, ACTIVE, '.alpha.md.lock'), '2147483646\n')
    const entry = join(import.meta.dir, '../../../src/plan/verbs.ts')
    const script = `const { runVerbWith, defaultDeps } = await import(${JSON.stringify(entry)}); const ph = process.argv.at(-1); const code = await runVerbWith('block', [ph], { cwd: process.cwd(), env: {}, stdout: () => {}, stderr: (t) => process.stderr.write(t) }, defaultDeps); process.exit(code)`
    const procs = PHASES.map((ph) => Bun.spawn(['bun', '-e', script, ph], { cwd: root, stdout: 'ignore', stderr: 'pipe' }))
    const codes = await Promise.all(procs.map((p) => p.exited))
    const text = bytes(root)
    for (const [i, code] of codes.entries()) if (code === 0) expect(text).toContain(`v: p${i} 1 BLOCKED `)
    expect(codes.filter((c) => c === 0).length).toBe(12)
    expect(readdirSync(join(root, ACTIVE))).toEqual(['alpha.md'])
  })
  test('a lock left by a dead process is taken over and removed', async () => {
    const root = await fresh()
    writeFileSync(join(root, ACTIVE, '.alpha.md.lock'), '2147483646\n')
    expect((await run(root, 'block', ['ship'])).code).toBe(0)
    expect(readdirSync(join(root, ACTIVE))).toEqual(['alpha.md'])
  })
})

describe('new validates before it runs anything', () => {
  test('an after: cycle is refused (field after), nothing run or written', async () => {
    const root = repo()
    const deps = fakeDeps()
    const r = await run(root, 'new', ['alpha', '--lane', 'tiny', '--phase', 'a', '--after', 'b', '--classes', 'unit', '--proof', 'x', '--phase', 'b', '--after', 'a', '--classes', 'unit', '--proof', 'y'], deps)
    expect(r.code).toBe(EXIT.REFUSED)
    expect(r.err).toMatch(REFUSAL)
    expect(r.err).toStartWith('refused: after: ')
    expect(deps.ran).toEqual([])
    expect(readdirSync(join(root, ACTIVE))).toEqual([])
  })
  test('a bad phase name exits 2 naming phase, no proof run', async () => {
    const root = repo()
    const deps = fakeDeps()
    const r = await run(root, 'new', ['alpha', '--lane', 'tiny', '--phase', 'Bad', '--classes', 'unit', '--proof', 'x'], deps)
    expect(r.code).toBe(EXIT.USAGE)
    expect(r.err).toStartWith('usage: phase: ')
    expect(deps.ran).toEqual([])
  })
  test('a CRLF block is malformed: next refuses, new does not prepend a second block', async () => {
    const root = repo()
    const crlf = '---\r\nzhrn-plan: 1\r\nlane: tiny\r\nphase: a\r\n---\r\n'
    writeFileSync(plan(root), crlf)
    const s = await run(root, 'next', [])
    expect(s.code).toBe(EXIT.REFUSED)
    expect(s.err).toMatch(REFUSAL)
    const deps = fakeDeps()
    expect((await run(root, 'new', NEW_ARGS('tiny'), deps)).code).toBe(EXIT.REFUSED)
    expect(deps.ran).toEqual([])
    expect(bytes(root)).toBe(crlf)
  })
})

describe('blockMalformed next runs on a tracked and an untracked plan', () => {
  for (const tracked of [true, false]) {
    test(tracked ? 'tracked' : 'untracked', async () => {
      const root = mkdtempSync(join(tmpdir(), 'zstack-cli-verbs-git-'))
      const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')))
      const git = (...a: string[]) => Bun.spawnSync(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: root, env, stdout: 'pipe', stderr: 'pipe' })
      git('init', '-q')
      git('commit', '-q', '--allow-empty', '-m', 'init')
      mkdirSync(join(root, ACTIVE), { recursive: true })
      const good = '---\nzhrn-plan: 1\nlane: tiny\nphase: a\n---\n'
      if (tracked) {
        writeFileSync(plan(root), good)
        git('add', '.')
        git('commit', '-q', '-m', 'plan')
      }
      writeFileSync(plan(root), '---\nzhrn-plan: 1\nlane: huge\n---\n')
      const r = await run(root, 'status', [])
      expect(r.code).toBe(EXIT.REFUSED)
      const next = r.err.slice(r.err.indexOf('; next: ') + 8).trim()
      expect(next.startsWith('git ')).toBe(true)
      const sh = Bun.spawnSync(['sh', '-c', next], { cwd: root, env: { ...env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' }, stdout: 'pipe', stderr: 'pipe' })
      expect(sh.exitCode).toBe(0)
      // Afterwards the plan is the committed one, or gone when it never was committed.
      if (tracked) expect(bytes(root)).toBe(good)
      else expect(existsSync(plan(root))).toBe(false)
    })
  }
})

/** The command after "; next: " of a refusal, run by sh in cwd. */
function runNext(err: string, cwd: string, env: Record<string, string | undefined> = process.env): number {
  const next = err.slice(err.indexOf('; next: ') + 8).trim()
  return Bun.spawnSync(['sh', '-c', next], { cwd, env, stdout: 'pipe', stderr: 'pipe' }).exitCode ?? 1
}

describe('a printed next runs from a subdirectory (N1)', () => {
  test('chmod next names the plan relative to the cwd', async () => {
    const root = await fresh()
    const sub = join(root, 'cli', 'src')
    mkdirSync(sub, { recursive: true })
    const before = bytes(root)
    chmodSync(plan(root), 0o444)
    try {
      const r = await run(root, 'block', ['ship'], fakeDeps(), sub)
      expect(r.code).toBe(EXIT.REFUSED)
      expect(r.err).toMatch(REFUSAL)
      expect(r.err).toEndWith(`; next: chmod u+w ../../${ACTIVE}/alpha.md\n`)
      expect(bytes(root)).toBe(before)
      expect(runNext(r.err, sub)).toBe(0)
      expect((await run(root, 'block', ['ship'], fakeDeps(), sub)).code).toBe(EXIT.OK)
    } finally {
      chmodSync(plan(root), 0o644)
    }
  })
  test('the lock rule names the lock relative to the cwd', async () => {
    const root = await fresh()
    const sub = join(root, 'docs')
    mkdirSync(sub)
    writeFileSync(join(root, ACTIVE, '.alpha.md.lock'), `${process.pid}\n`)
    const r = await run(root, 'block', ['ship'], { ...fakeDeps(), lockWaitMs: 50 }, sub)
    expect(r.code).toBe(EXIT.REFUSED)
    expect(r.err).toMatch(REFUSAL)
    expect(r.err).toContain(` ../${ACTIVE}/.alpha.md.lock; next: `)
  })
  for (const tracked of [true, false]) {
    test(`git stash next restores a malformed ${tracked ? 'tracked' : 'untracked'} plan from a subdirectory`, async () => {
      const root = mkdtempSync(join(tmpdir(), 'zstack-cli-verbs-git-'))
      const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_'))), GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' }
      const git = (...a: string[]) => Bun.spawnSync(['git', ...a], { cwd: root, env, stdout: 'pipe', stderr: 'pipe' })
      git('init', '-q')
      git('commit', '-q', '--allow-empty', '-m', 'init')
      mkdirSync(join(root, ACTIVE), { recursive: true })
      const sub = join(root, 'cli')
      mkdirSync(sub)
      writeFileSync(join(sub, 'keep'), '')
      const good = '---\nzhrn-plan: 1\nlane: tiny\nphase: a\n---\n'
      if (tracked) {
        writeFileSync(plan(root), good)
        git('add', '.')
        git('commit', '-q', '-m', 'plan')
      }
      writeFileSync(plan(root), '---\nzhrn-plan: 1\nlane: huge\n---\n')
      const r = await run(root, 'status', [], fakeDeps(), sub)
      expect(r.code).toBe(EXIT.REFUSED)
      expect(r.err).toContain(`; next: git stash push -u -- ../${ACTIVE}/alpha.md\n`)
      expect(runNext(r.err, sub, env)).toBe(0)
      if (tracked) expect(bytes(root)).toBe(good)
      else expect(existsSync(plan(root))).toBe(false)
    })
  }
})

describe('new checks write access before anything runs (N2, N5)', () => {
  test('an unwritable plans directory is refused before a proof runs', async () => {
    const root = repo()
    const dir = join(root, ACTIVE)
    const deps = fakeDeps()
    chmodSync(dir, 0o555)
    try {
      const r = await run(root, 'new', NEW_ARGS('tiny'), deps)
      expect(r.code).toBe(EXIT.REFUSED)
      expect(r.err).toEndWith(`; next: chmod u+w ${ACTIVE}\n`)
      expect(deps.ran).toEqual([])
    } finally {
      chmodSync(dir, 0o755)
    }
  })
  test('a missing plans directory under a read-only parent names that parent, and the next works', async () => {
    const root = mkdtempSync(join(tmpdir(), 'zstack-cli-verbs-'))
    mkdirSync(join(root, '.git'))
    mkdirSync(join(root, '.monows'))
    chmodSync(join(root, '.monows'), 0o555)
    const deps = fakeDeps()
    try {
      const r = await run(root, 'new', NEW_ARGS('tiny'), deps)
      expect(r.code).toBe(EXIT.REFUSED)
      expect(r.err).toMatch(REFUSAL)
      expect(r.err).toEndWith('; next: chmod u+w .monows\n')
      expect(deps.ran).toEqual([])
      expect(runNext(r.err, root)).toBe(0)
      expect((await run(root, 'new', NEW_ARGS('tiny'))).code).toBe(EXIT.OK)
    } finally {
      chmodSync(join(root, '.monows'), 0o755)
    }
  })
})

describe('lock expiry (N3, N4)', () => {
  test('a lock older than the stale age is taken over even when its pid is alive', async () => {
    const root = await fresh()
    const lock = join(root, ACTIVE, '.alpha.md.lock')
    writeFileSync(lock, `${process.pid}\n`) // pid reuse: a live, unrelated process
    const old = new Date(Date.now() - 60_000)
    utimesSync(lock, old, old)
    expect((await run(root, 'block', ['ship'], { ...fakeDeps(), lockWaitMs: 50 })).code).toBe(EXIT.OK)
    expect(readdirSync(join(root, ACTIVE))).toEqual(['alpha.md'])
  })
  test('a fresh lock held by a live pid refuses: the next re-runs the command, never removes the lock', async () => {
    const root = await fresh()
    const lock = join(root, ACTIVE, '.alpha.md.lock')
    writeFileSync(lock, `${process.pid}\n`)
    const deps = { ...fakeDeps(), lockWaitMs: 50 }
    const r = await run(root, 'block', ['ship'], deps)
    expect(r.code).toBe(EXIT.REFUSED)
    expect(r.err).toMatch(REFUSAL)
    expect(r.err).toContain('expires 30s after its mtime')
    expect(r.err).toEndWith('; next: zstack-cli plan block ship\n')
    // Arguments are quoted for the shell; --plan is kept as given.
    const a = await run(root, 'amend', ['build', '--classes', 'unit', '--proof', "it's ok", '--plan', 'alpha'], deps)
    expect(a.err).toMatch(REFUSAL)
    expect(a.err).toEndWith(`; next: zstack-cli plan amend build --classes unit --proof 'it'\\''s ok' --plan alpha\n`)
    // A command too long for the 40-token line keeps the verb and asks for the same arguments.
    const long = await run(root, 'amend', ['build', '--classes', 'unit', '--proof', `echo ${'x'.repeat(150)}`], deps)
    expect(long.err).toMatch(REFUSAL)
    expect(long.err).toEndWith('; next: zstack-cli plan amend <same arguments>\n')
    expect(Math.ceil(Buffer.byteLength(long.err) / 4)).toBeLessThanOrEqual(40)
    expect(readFileSync(lock, 'latin1')).toBe(`${process.pid}\n`)
  })
  test('a dead-pid lock behind a fresh takeover guard refuses at the wait deadline, not later', async () => {
    const root = await fresh()
    const lock = join(root, ACTIVE, '.alpha.md.lock')
    writeFileSync(lock, '2147483646\n')
    writeFileSync(`${lock}.takeover`, '')
    const start = Date.now()
    const r = await run(root, 'block', ['ship'], { ...fakeDeps(), lockWaitMs: 200 })
    expect(Date.now() - start).toBeLessThan(1500)
    expect(r.code).toBe(EXIT.REFUSED)
    expect(r.err).toStartWith('refused: lock: ')
  })
})
