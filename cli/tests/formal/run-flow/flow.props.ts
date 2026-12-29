// fast-check properties of a run until live, driven through the real `zstack-cli plan` verbs in a temp
// directory: real files and locks, with git, the version command and the live check faked. What
// people said and what really ran is kept beside the plan and never read back from it.
// Coverage: property, sampled, real code. flow.tlats checks the same promises on every order of steps.

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { array, asyncProperty, constant, constantFrom, integer, oneof, option, record, type Arbitrary } from 'fast-check'
import type * as Verbs from '../../../src/plan/verbs'
import type { VerbDeps } from '../../../src/plan/verbs'
import type { PlanContext, VerbName } from '../../../src/plan/types'
import type { Prop } from '../_lib/fc'

type M = Pick<typeof Verbs, 'runVerbWith'>

/** What each commit holds besides this plan's file: 0 and 1 the same, as before and after a clean merge; 2 other code; git does not have 3; 4 another plan's file. */
const HOLDS = ['', '', 'app.txt', null, '.monows/plans/active/other.md']
/** What runs before the first deploy and after a roll back. */
const OLD = 9
const sha = (commit: number): string => String(commit).repeat(40)
const goalText = (version: number): string =>
  `# demo\n\n## Goal\n- outcome: version ${version}\n- assumptions: none\n- requirements:\n  - R1: x | acceptance: \`true\` | source: owner\n\n## Log\n`

type Ask = 'goal' | 'deploy' | 'accept'
/** moved: the check passes, and another version runs by then. */
type Ends = 'pass' | 'fail' | 'crash' | 'moved'
type Step =
  | { do: 'edit'; goal: number }
  | { do: 'gate'; verdict: 'APPROVED' | 'REQUEST_CHANGES'; at: number }
  | { do: 'amend'; proof: string }
  | { do: 'answer'; ask: Ask; yes: boolean; by: string; at: number }
  | { do: 'ask'; at: number }
  | { do: 'deploy'; at: number; lands: boolean; meanwhile?: Step }
  | { do: 'live'; at: number; ends: Ends; meanwhile: Step | null }
  | { do: 'roll back' }
  | { do: 'close' }

const ROLE = { goal: 'owner', deploy: 'owner', accept: 'client' } as const
const yes = (ask: Ask, at = 0): Step => ({ do: 'answer', ask, yes: true, by: ROLE[ask], at })
const live = (ends: Ends): Step => ({ do: 'live', at: 1, ends, meanwhile: null })
const deploy: Step = { do: 'deploy', at: 1, lands: true }
const close: Step = { do: 'close' }
/** The client takes the accept yes back. */
const takenBack: Step = { do: 'answer', ask: 'accept', yes: false, by: 'client', at: 0 }
/** The ways a run should go: straight; with a check that failed or saw another version, a refused retry, a roll back and a new deploy yes; with a recheck that was killed; with a second deploy; with a deploy that failed. */
const RUN: Step[] = [{ do: 'gate', verdict: 'APPROVED', at: 0 }, yes('deploy'), yes('accept'), deploy, live('pass'), close]
const CHECKED_AGAIN: Step[] = [yes('deploy'), deploy, live('pass'), close]
const RUNS: Step[][] = [
  RUN,
  ...(['fail', 'moved'] as const).map((ends) => [...RUN.slice(0, 4), live(ends), live('pass'), { do: 'roll back' as const }, deploy, ...CHECKED_AGAIN]),
  [...RUN.slice(0, 5), live('crash'), close, live('pass'), ...CHECKED_AGAIN],
  [...RUN.slice(0, 5), { do: 'roll back' }, deploy, yes('deploy'), close, deploy, live('pass'), close],
  [...RUN.slice(0, 3), { do: 'deploy', at: 1, lands: false }, deploy, ...CHECKED_AGAIN],
]
const LONGEST = Math.max(...RUNS.map((run) => run.length))

const at = constantFrom(0, 1, 1, 2, 2, 3, 4)
const answerArb: Arbitrary<Step> = record({ do: constant('answer' as const), ask: constantFrom<Ask>('goal', 'deploy', 'accept'), yes: constantFrom(true, true, false), by: constantFrom('owner', 'client', 'agent'), at })
const editArb: Arbitrary<Step> = record({ do: constant('edit' as const), goal: constantFrom(0, 1) })
const stepArb: Arbitrary<Step> = oneof(
  answerArb,
  constantFrom(yes('goal'), yes('deploy'), yes('accept'), yes('deploy', 2), yes('accept', 2), yes('deploy', 4)),
  editArb,
  record({ do: constant('deploy' as const), at, lands: constantFrom(true, true, false) }),
  record({ do: constant('ask' as const), at }),
  record({ do: constant('live' as const), at: constantFrom(1, 1, 1, 2), ends: constantFrom<Ends>('pass', 'pass', 'fail', 'crash', 'moved'), meanwhile: option(oneof(answerArb, constantFrom(yes('deploy')), editArb), { freq: 2 }) }),
  constantFrom<Step>(...[takenBack, { do: 'edit' as const, goal: 1 }, yes('deploy')].map((meanwhile) => ({ do: 'live' as const, at: 1, ends: 'pass' as const, meanwhile: meanwhile as Step }))),
  // While the version command runs: another session starts the same deploy, or the client takes the yes back.
  constantFrom<Step>({ ...deploy, meanwhile: deploy }, { ...deploy, meanwhile: takenBack }),
  constantFrom(live('pass'), live('fail'), live('crash'), live('crash'), live('moved')),
  constantFrom<Step>({ do: 'gate', verdict: 'APPROVED', at: 0 }, { do: 'gate', verdict: 'APPROVED', at: 2 }, { do: 'gate', verdict: 'REQUEST_CHANGES', at: 0 }, { do: 'amend', proof: 'true' }, { do: 'amend', proof: 'bun test' }, { do: 'roll back' }, { do: 'close' }),
)
/** One of those runs with some steps put in between, one perhaps left out, and perhaps a second try at the end. */
const scenario = record({
  run: constantFrom(...RUNS),
  drop: option(integer({ min: 0, max: LONGEST - 1 })),
  extra: array(record({ before: integer({ min: 0, max: LONGEST }), step: stepArb }), { maxLength: 5 }),
  again: constantFrom(true, false),
}).map(({ run, drop, extra, again }) => [
  ...[...run, null].flatMap((step, i) => [...extra.filter((e) => e.before === i).map((e) => e.step), ...(step === null || i === drop ? [] : [step])]),
  ...(again ? RUN.slice(1) : []),
])

type Said = { at: number; goal: number } | null

/** One run: the plan file under the real verbs, and the world around it. */
class Run {
  readonly root = mkdtempSync(join(tmpdir(), 'zstack-cli-formal-flow-'))
  readonly path = join(this.root, '.monows/plans/active/demo.md')
  goal = 0
  said: Record<Ask, Said> = { goal: { at: 0, goal: 0 }, deploy: null, accept: null }
  proofs = 'as locked'
  judged: { proofs: string; at: number } | null = null
  running = OLD
  /** What the last live check passed on, null when it did not pass. */
  passed: Said = null
  /** A live check failed since the last deploy yes, or a recheck was killed: only the owner clears it. */
  failed = false
  /** That yes let a deploy go already. */
  spent = false
  closed = false
  /** The deploy answers and deploys so far. A check that saw one come in backs nothing. */
  turns = 0
  /** The last check was killed, so the verb that ran it exits 3. */
  killed = false
  /** An approval was touched while a check ran: the verbs may then refuse more than they must. */
  crossed = false

  constructor(private readonly m: M, private readonly tally: Map<string, number>, start: string) {
    mkdirSync(join(this.root, '.git'))
    mkdirSync(join(this.root, '.monows/plans/active'), { recursive: true })
    writeFileSync(this.path, start)
  }
  dispose(): void {
    rmSync(this.root, { recursive: true, force: true })
  }
  text(): string {
    return readFileSync(this.path, 'latin1')
  }
  async verb(verb: VerbName, args: string[], proof: VerbDeps['runProof'] = async () => 0, meanwhile = async (): Promise<void> => {}): Promise<{ code: number; out: string }> {
    let out = ''
    const ctx: PlanContext = { cwd: this.root, env: {}, stdout: (t) => (out += t), stderr: () => {} }
    const code = await this.m.runVerbWith(verb, args, ctx, {
      resolveHead: async () => sha(1),
      runProof: proof,
      runVersion: async () => {
        const out = `${sha(this.running)}\n`
        await meanwhile()
        return { code: 0, out }
      },
      changedPaths: (_root, from, to) => {
        const [a, b] = [HOLDS[Number(from[0])], HOLDS[Number(to[0])]]
        return a == null || b == null ? null : from === to ? [] : ['.monows/plans/active/demo.md', ...(a === b ? [] : [a, b].filter((path) => path !== ''))]
      },
    })
    if ((code === 3 && !this.killed) || code === 2) throw new Error(`zstack-cli plan ${verb} ${args.join(' ')} exited ${code}`)
    return { code, out }
  }
  count(what: string): void {
    this.tally.set(what, (this.tally.get(what) ?? 0) + 1)
  }

  /** The phase is judged on its current proofs and on what this commit holds, both people said yes to what this commit holds, for the Goal as it is now, and the Goal itself is confirmed. */
  approved(commit: number): boolean {
    const held = HOLDS[commit]
    return held != null && this.judged?.proofs === this.proofs && HOLDS[this.judged.at] === held && this.said.goal?.goal === this.goal && (['deploy', 'accept'] as const).every((ask) => this.said[ask]?.goal === this.goal && HOLDS[this.said[ask]?.at ?? 3] === held)
  }

  /** Takes a step; returns the promise the verbs broke, or null. */
  async step(step: Step): Promise<string | null> {
    this.killed = false
    const before = this.text()
    let broken: string | null = null
    switch (step.do) {
      case 'edit':
        if (this.closed) return null
        this.goal = step.goal
        writeFileSync(this.path, before.replace(/version \d/, `version ${step.goal}`), 'latin1')
        return null
      case 'gate': {
        const { code } = await this.verb('gate', ['build', '--verdict', step.verdict, '--mode', 'gate', '--judge', 'same-session', '--judge-model', 'opus', '--sha', sha(step.at)])
        if (code === 0) this.judged = step.verdict === 'APPROVED' ? { proofs: this.proofs, at: step.at } : null
        break
      }
      case 'amend': {
        const { code } = await this.verb('amend', ['build', '--classes', 'unit', '--proof', 'true', '--proof', step.proof])
        if (code === 0) this.proofs = step.proof
        break
      }
      case 'answer': {
        const mine = step.ask === 'goal' ? step.by !== 'client' : step.by === ROLE[step.ask]
        const word = step.yes ? 'yes' : 'no'
        const args = [step.ask, word, '--by', step.by]
        let code: number
        if (step.ask === 'goal') {
          const hash = /^hash: (\w+)$/m.exec((await this.verb('answer', args)).out)?.[1]
          code = hash === undefined ? 1 : (await this.verb('answer', [...args, '--confirm', hash])).code
        } else code = (await this.verb('answer', [...args, '--sha', sha(step.at)])).code
        if (code === 0 && !mine) return `${step.by} answered ${step.ask}`
        if (code !== 0) break
        this.said[step.ask] = step.yes ? { at: step.at, goal: this.goal } : null
        if (step.ask === 'deploy') this.turns += 1
        if (step.ask === 'deploy' && step.yes) {
          this.failed = this.spent = false
          this.passed = null
        }
        return this.closed ? 'an answer after the close' : null
      }
      case 'ask':
      case 'deploy': {
        const ran = this.running
        const { code } = await this.verb('may-deploy', ['--sha', sha(step.at), '--version-cmd', 'version', ...(step.do === 'deploy' ? ['--start'] : [])], undefined, async () => {
          if (step.do !== 'deploy' || step.meanwhile === undefined || step.at === this.running) return
          this.crossed = true
          this.count('changed while the version was read')
          broken ??= await this.step(step.meanwhile)
        })
        if (broken !== null) return broken
        const covered = this.approved(step.at) && !this.failed && !this.closed
        const runs = ran === step.at
        const right = covered && (runs || (!this.spent && this.passed === null))
        this.count(step.do === 'ask' ? 'asked' : code === 4 ? 'already running' : code !== 0 ? 'deploy refused' : step.lands ? 'deployed' : 'deploy failed')
        if (code === 0 && (!right || runs)) return `commit ${step.at} let go without an unused yes that covers it, or though it runs`
        if (code === 4 && !(covered && runs)) return `commit ${step.at} called running and approved, and it is not both`
        if (code === 1 && right && !this.crossed) return `commit ${step.at} refused though approved`
        if (code !== 0 || step.do === 'ask') break
        this.spent = true
        this.turns += 1
        this.passed = null
        if (step.lands) this.running = step.at
        return null
      }
      case 'live': {
        let ran = false
        const { code } = await this.verb('answer', ['live', '--sha', sha(step.at), '--version-cmd', 'version', '--', 'check'], async () => {
          if (this.running !== step.at || !this.approved(step.at)) broken = `commit ${step.at} checked while ${this.running} runs, or without its approvals`
          if (this.failed) broken = `commit ${step.at} checked again after a check that failed`
          ran = true
          const before = this.turns
          const again = this.passed !== null
          this.passed = null
          if (step.meanwhile !== null) {
            this.crossed = true
            this.count('answered during a check')
            broken ??= await this.step(step.meanwhile)
          }
          this.count(`check: ${step.ends}`)
          if (step.ends === 'crash') {
            // A recheck took the standing yes back first, unless an answer came in since.
            this.failed ||= again && before === this.turns
            this.killed = true
            throw new Error('killed')
          }
          if (step.ends === 'moved') this.running = OLD
          this.passed = step.ends === 'pass' && before === this.turns ? { at: step.at, goal: this.goal } : null
          this.failed = step.ends !== 'pass'
          return step.ends === 'fail' ? 1 : 0
        })
        if (broken !== null) return broken
        // A pass that came to nothing, because an approval was gone when it ended, backs nothing later.
        if (ran && code !== 0) this.passed = null
        if (code === 0 && this.passed === null) return 'a live yes without a passing check'
        if (code === 0 && !this.approved(step.at)) return 'a live yes for a commit whose approvals are gone'
        return null
      }
      case 'roll back':
        if (this.failed) this.running = OLD
        return null
      case 'close': {
        const { code } = await this.verb('close', [])
        const right = this.passed?.goal === this.goal && this.approved(this.passed.at) && !this.failed && !this.closed
        this.count(code === 0 ? 'closed' : 'close refused')
        if (code === 0 && !right) return 'closed before a passing live check of the approved code since the last deploy yes, or with a phase not judged'
        if (code === 1 && right && !this.crossed) return 'not closed though all is done'
        if (code === 0) this.closed = true
        break
      }
    }
    return null
  }
}

/** A plan locked until live with its one phase, written by the real verbs once and copied into every run. */
async function start(m: M): Promise<string> {
  const run = new Run(m, new Map(), '')
  try {
    rmSync(run.path)
    await run.verb('new', ['demo', '--lane', 'tiny'])
    writeFileSync(run.path, run.text().replace(/# demo\n[^]*$/, goalText(0)), 'latin1')
    const lock = ['--until', 'live', '--decides', 'owner', '--accepts', 'client', '--by', 'owner']
    const hash = /^hash: (\w+)$/m.exec((await run.verb('lock', lock)).out)?.[1] as string
    await run.verb('lock', [...lock, '--confirm', hash])
    await run.verb('new', ['demo', '--phase', 'build', '--classes', 'unit', '--proof', 'true'])
    return run.text()
  } finally {
    run.dispose()
  }
}

export function flowProps(m: M): Record<string, Prop> {
  const tally = new Map<string, number>()
  let plan: Promise<string> | null = null
  return {
    // Only code both people approved is deployed, once for each deploy yes and only with every phase judged and one of them on that code, and
    // nothing closes before a check of the live version passed after that yes, with no failed one since. What is right is not refused either.
    keepsItsPromises: asyncProperty(scenario, async (steps) => {
      const run = new Run(m, tally, await (plan ??= start(m)))
      try {
        for (const [i, step] of steps.entries()) {
          const broken = await run.step(step)
          if (broken !== null) throw new Error(`step ${i + 1}, ${step.do}: ${broken}`)
        }
      } finally {
        run.dispose()
      }
    }) as unknown as Prop,
    // Not vacuous: the runs above reached every outcome, each at least 10 times.
    nonVacuous: asyncProperty(constant(null), async () =>
      ['asked', 'deployed', 'deploy failed', 'deploy refused', 'changed while the version was read', 'already running', 'answered during a check', 'check: pass', 'check: fail', 'check: crash', 'check: moved', 'closed', 'close refused'].every((what) => (tally.get(what) ?? 0) >= 10),
    ) as unknown as Prop,
  }
}
