// fast-check properties of the `zstack-cli plan` writing verbs (cli/src/plan/verbs.ts),
// driven through the real runVerbWith with fake deps in a temp repository, as
// tests/unit/plan/verbs.test.ts does. Written against the module, so the pass
// check runs them on the real file and the broken check on a mutant of it.
// Coverage: property, sampled, real code (file I/O real, HEAD and proofs faked).

import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { array, asyncProperty, constant, constantFrom, oneof, record, tuple, type Arbitrary } from 'fast-check'
import { endLine, parseBlock } from '../../../src/plan/block'
import { phaseDone } from '../../../src/plan/model'
import type * as Verbs from '../../../src/plan/verbs'
import type { VerbDeps } from '../../../src/plan/verbs'
import { EXIT, JUDGES, LANES, MODES, type Block, type PlanContext, type VerbName } from '../../../src/plan/types'
import type { Prop } from '../_lib/fc'

type VerbModule = Pick<typeof Verbs, 'runVerbWith' | 'laneOk' | 'isBlocked' | 'nextLine'>

const HEAD = 'c0ffee'.padEnd(40, '0')
/** docs waits for nothing, and only a plan made with it has it: elsewhere it is an unknown phase. */
const PHASES = ['build', 'ship', 'docs'] as const
const deps: VerbDeps = { resolveHead: async () => HEAD, runProof: async () => 0 }

type Cmd = { verb: VerbName; args: string[] }

const phaseArb = constantFrom<string>(...PHASES)
const cmdArb: Arbitrary<Cmd> = oneof(
  { weight: 5, arbitrary: record({ phase: phaseArb, verdict: constantFrom('APPROVED', 'APPROVE_WITH_REQUESTS', 'REQUEST_CHANGES'), mode: constantFrom(...MODES), judge: constantFrom(...JUDGES) })
      .map(({ phase, verdict, mode, judge }) => ({ verb: 'gate' as const, args: [phase, '--verdict', verdict, '--mode', mode, '--judge', judge, '--judge-model', 'opus'] })) },
  { weight: 2, arbitrary: record({ phase: phaseArb, proof: constantFrom('true', 'bun test', 'bash ci.sh') }).map(({ phase, proof }) => ({ verb: 'amend' as const, args: [phase, '--classes', 'unit', '--proof', proof] })) },
  { weight: 1, arbitrary: phaseArb.map((phase) => ({ verb: 'block' as const, args: [phase] })) },
  { weight: 1, arbitrary: phaseArb.map((phase) => ({ verb: 'unblock' as const, args: [phase] })) },
  { weight: 2, arbitrary: constant<Cmd>({ verb: 'close', args: [] }) },
  { weight: 1, arbitrary: constant<Cmd>({ verb: 'abandon', args: ['--reason', 'owner dropped it'] }) },
)

/** Both phases approved in any mode and by any judge, then a close: a phase the lane does not take is the common case here, not a rare one. */
const nearClose = tuple(...['build', 'ship'].map((phase) => record({ mode: constantFrom(...MODES), judge: constantFrom(...JUDGES) }).map(({ mode, judge }): Cmd => ({ verb: 'gate', args: [phase, '--verdict', 'APPROVED', '--mode', mode, '--judge', judge, '--judge-model', 'opus'] }))))
  .map((gates): Cmd[] => [...gates, { verb: 'close', args: [] }])
const scenario = record({ lane: constantFrom(...LANES), cmds: oneof({ weight: 2, arbitrary: array(cmdArb, { minLength: 1, maxLength: 14 }) }, { weight: 1, arbitrary: nearClose }) })

class Plan {
  readonly root = mkdtempSync(join(tmpdir(), 'zstack-cli-formal-verbs-'))
  readonly path = join(this.root, '.monows/plans/active/alpha.md')
  constructor(private readonly m: VerbModule) {
    mkdirSync(join(this.root, '.git'))
    mkdirSync(join(this.root, '.monows/plans/active'), { recursive: true })
  }
  async run(verb: VerbName, args: string[]): Promise<number> {
    const ctx: PlanContext = { cwd: this.root, env: {}, stdout: () => {}, stderr: () => {} }
    return this.m.runVerbWith(verb, args, ctx, deps)
  }
  bytes(): string {
    return readFileSync(this.path, 'latin1')
  }
  block(): { block: Block; body: string } {
    const text = this.bytes()
    const p = parseBlock(text)
    if (!p.ok) throw new Error(`plan does not parse: ${JSON.stringify(p)}`)
    return { block: p.block, body: text.slice(p.end) }
  }
  dispose(): void {
    rmSync(this.root, { recursive: true, force: true })
  }
}

async function fresh(m: VerbModule, lane: string, docs = false): Promise<Plan> {
  const plan = new Plan(m)
  const args = ['alpha', '--lane', lane, '--phase', 'build', '--classes', 'unit', '--proof', 'true', '--phase', 'ship', '--after', 'build', '--classes', 'unit', '--proof', 'true', ...(docs ? ['--phase', 'docs', '--classes', 'unit', '--proof', 'true'] : [])]
  const code = await plan.run('new', args)
  if (code !== EXIT.OK) throw new Error(`new exited ${code}`)
  return plan
}

/** Every phase done and lane-ok: what `close` must see before it writes. */
const closable = (m: VerbModule, b: Block): boolean => b.phases.every((ph) => phaseDone(b, ph.name) && m.laneOk(b, ph.name))

/** The safety rules each step of a random verb sequence must keep; null when it kept them. */
function stepFault(m: VerbModule, cmd: Cmd, code: number, before: { block: Block; body: string; bytes: string }, plan: Plan): string | null {
  const bytes = plan.bytes()
  if (code !== EXIT.OK && code !== EXIT.REFUSED) return `exit ${code}`
  if (code === EXIT.REFUSED) return bytes === before.bytes ? null : 'a refusal changed the file'
  const after = plan.block()
  // One accepted write appends exactly one record and keeps the body byte for byte.
  if (after.body !== before.body) return 'the body changed'
  if (after.block.records.length !== before.block.records.length + 1) return 'not exactly one record appended'
  if (JSON.stringify(after.block.records.slice(0, -1)) !== JSON.stringify(before.block.records)) return 'earlier records changed'
  const b = before.block
  if (endLine(b) !== null) return `${cmd.verb} accepted on a closed or abandoned plan`
  if (cmd.verb === 'close' && !closable(m, b)) return 'close accepted while a phase is not done or not lane-ok'
  if (cmd.verb === 'gate') {
    const phase = cmd.args[0] as string
    if (m.isBlocked(b, phase)) return `gate accepted on blocked ${phase}`
    const deps = b.phases.find((ph) => ph.name === phase)?.after ?? []
    if (!deps.every((d) => phaseDone(b, d))) return `gate accepted on ${phase} before its after: phases are done`
  }
  return null
}

/** The command `nextLine` prints, as verb and args; null when it says next: none. */
function suggested(line: string): Cmd | null {
  const m = /next: zstack-cli plan (\S+)(.*)$/.exec(line.trim())
  if (m === null) return null
  const args = (m[2] as string).trim().split(/\s+/).filter((x) => x !== '').map((x) => (x === '<id>' ? 'opus' : x))
  return { verb: m[1] as VerbName, args }
}

/** What is wrong with the phases the next line lists; null when they are all that can run now, or the first blocked one when none can. */
function listsReady(m: VerbModule, b: Block, line: string): string | null {
  if (endLine(b) !== null) return null
  const waiting = b.phases.filter((ph) => (!phaseDone(b, ph.name) || !m.laneOk(b, ph.name)) && ph.after.every((d) => phaseDone(b, d)))
  const free = waiting.filter((ph) => !m.isBlocked(b, ph.name)).map((ph) => ph.name)
  const want = free.length > 0 ? free : waiting.slice(0, 1).map((ph) => ph.name)
  const got = want.length === 0 ? [] : (line.split(';')[0] as string).split(', ').map((word) => word.split(' ')[0])
  return JSON.stringify(got) === JSON.stringify(want) ? null : `listsReady: next lists ${got.join(',')}, ${want.join(',')} can run`
}

export function verbsProps(m: VerbModule): Record<string, Prop> {
  return {
    // Every step: refusal leaves the bytes, acceptance appends one line and respects
    // the ended, blocked, after: and close rules (verbs.ts verbGate, verbClose).
    safety: asyncProperty(scenario, async ({ lane, cmds }) => {
      const plan = await fresh(m, lane)
      try {
        for (const cmd of cmds) {
          const bytes = plan.bytes()
          const before = { ...plan.block(), bytes }
          const code = await plan.run(cmd.verb, cmd.args)
          const fault = stepFault(m, cmd, code, before, plan)
          if (fault !== null) throw new Error(`${cmd.verb} ${cmd.args.join(' ')}: ${fault}`)
        }
        return true
      } finally {
        plan.dispose()
      }
    }),
    // From any reachable state, the command `zstack-cli plan next` prints is accepted (exit 0), and the line lists
    // every phase that can run now (R12: listsReady).
    nextIsAccepted: asyncProperty(scenario, async ({ lane, cmds }) => {
      const plan = await fresh(m, lane, true)
      try {
        for (const cmd of cmds) await plan.run(cmd.verb, cmd.args)
        const line = m.nextLine(plan.block().block, '')
        const next = suggested(line)
        const listed = listsReady(m, plan.block().block, line)
        if (listed !== null) throw new Error(listed)
        if (next === null) return endLine(plan.block().block) !== null
        const code = await plan.run(next.verb, next.args)
        if (code !== EXIT.OK) throw new Error(`next said "${line.trim()}" and it exited ${code}`)
        return true
      } finally {
        plan.dispose()
      }
    }),
  }
}
