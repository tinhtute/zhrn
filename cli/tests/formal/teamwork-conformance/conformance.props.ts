// fast-check properties of the runtime-conformance exercise (cli/src/teamwork/conformance.ts):
// the real mock runtime with injected faults must fail the exercise, and with none must pass
// it, written against the module so the pass check runs them on the real file and the broken
// check on a mutant of it. Coverage: property, sampled, real code (the mock runtime as the
// runtime under test; each fault is one broken TeamworkRuntime rule).
// Timing: the exercise waits SETTLE_MS (250 ms) twice and polls every 25 ms; this file makes
// every setTimeout fire at 0 ms and passes turnTimeoutMs 40, so one run takes milliseconds.

import { asyncProperty, constant, sample, subarray } from 'fast-check'
import type * as Conformance from '../../../src/teamwork/conformance'
import { MockTeamworkRuntime } from '../../../src/teamwork/mock'
import type { TeamworkAgentHandle, TeamworkMessageKind, TeamworkRuntime, TeamworkSpawnSpec } from '../../../src/teamwork/types'
import { SEED, type Prop } from '../_lib/fc'

type ConformanceModule = Pick<typeof Conformance, 'runTeamworkConformance'>

const realSetTimeout = globalThis.setTimeout
globalThis.setTimeout = ((fn: (...a: unknown[]) => void, _ms?: number, ...a: unknown[]) => realSetTimeout(fn, 0, ...a)) as typeof setTimeout

/** Each fault breaks one rule a runtime must keep; the exercise must catch every one. */
export const FAULTS = [
  'spawnDropsPrompt', // the spawn prompt is never persisted
  'spawnSplitsPrompt', // the hostile spawn prompt persists as two turns
  'steerDropped', // a steer is accepted but never persisted
  'steerSplit', // a steer persists as two turns
  'steerRefused', // a steer is not accepted
  'stopIgnored', // stop leaves the agent running
  'sendRestarts', // a send after stop restarts the session instead of refusing
  'pickupDropsPrompt', // pickup restarts the session without its prompt
  'noTurns', // inspect does not report persisted turns
] as const
type Fault = (typeof FAULTS)[number]

/** The real mock runtime with the given faults injected around it. */
export class FaultyRuntime implements TeamworkRuntime {
  readonly name = 'faulty-mock'
  private readonly inner = new MockTeamworkRuntime()
  private readonly bonus = new Map<string, number>()
  private readonly running = new Set<string>()
  constructor(private readonly faults: ReadonlySet<Fault>) {}
  private add(h: TeamworkAgentHandle, n: number) {
    this.bonus.set(h.sessionId, (this.bonus.get(h.sessionId) ?? 0) + n)
  }
  async spawn(spec: TeamworkSpawnSpec) {
    const h = await this.inner.spawn(spec)
    if (this.faults.has('spawnDropsPrompt')) this.add(h, -1)
    if (this.faults.has('spawnSplitsPrompt')) this.add(h, 1)
    return h
  }
  async send(h: TeamworkAgentHandle, message: string, kind: TeamworkMessageKind) {
    if (kind === 'steer' && this.faults.has('steerRefused')) return { accepted: false, disposition: 'refused' }
    if (this.running.has(h.sessionId)) return { accepted: true, disposition: 'queued' }
    let r
    try {
      r = await this.inner.send(h, message, kind)
    } catch (e) {
      if (!this.faults.has('sendRestarts')) throw e
      return { accepted: true, disposition: 'started' }
    }
    if (kind === 'steer' && this.faults.has('steerDropped')) this.add(h, -1)
    if (kind === 'steer' && this.faults.has('steerSplit')) this.add(h, 1)
    return r
  }
  async inspect(h: TeamworkAgentHandle) {
    const i = await this.inner.inspect(h)
    const state = this.running.has(h.sessionId) ? 'idle' : i.state
    const turns = i.turns === undefined ? undefined : i.turns + (this.bonus.get(h.sessionId) ?? 0)
    return this.faults.has('noTurns') ? { state, sessionId: i.sessionId } : { ...i, state, ...(turns === undefined ? {} : { turns }) }
  }
  async stop(h: TeamworkAgentHandle) {
    if (this.faults.has('stopIgnored')) this.running.add(h.sessionId)
    else await this.inner.stop(h)
  }
  async pickup(h: TeamworkAgentHandle, prompt: string) {
    if (this.running.has(h.sessionId)) throw new Error(`mock agent ${h.sessionId} is not stopped`)
    const r = await this.inner.pickup(h, prompt)
    if (this.faults.has('pickupDropsPrompt')) this.add(h, -1)
    return r
  }
}

const faultSets = subarray([...FAULTS], { maxLength: 2 })
const run = (m: ConformanceModule, faults: Fault[]) => m.runTeamworkConformance(new FaultyRuntime(new Set(faults)), { cwd: '/', turnTimeoutMs: 40 })
const STEPS = ['spawn', 'initial inspect', 'steering', 'stopped inspect', 'stopped send rejected', 'recovered by pickup', 'final inspect', 'first post-pickup turn']

export function conformanceProps(m: ConformanceModule): Record<string, Prop> {
  return {
    // A faithful runtime passes with the full evidence trail, in order; any injected fault fails the exercise.
    exact: asyncProperty(faultSets, async (faults) => {
      const r = await run(m, faults)
      if (faults.length > 0) return !r.ok && r.evidence[r.evidence.length - 1]?.step === 'failure'
      return r.ok && JSON.stringify(r.evidence.map((e) => e.step)) === JSON.stringify(STEPS)
    }) as unknown as Prop,
    // Not vacuous: over this seed's 100 fault sets, every single fault occurs and at least 10 are fault-free.
    nonVacuous: asyncProperty(constant(null), async () => {
      const batch = await sample(faultSets, { seed: SEED, numRuns: 100 })
      return FAULTS.every((f) => batch.some((s) => s.length === 1 && s[0] === f)) && batch.filter((s) => s.length === 0).length >= 10
    }) as unknown as Prop,
  }
}
