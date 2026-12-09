import type { TeamworkAgentHandle, TeamworkRuntime } from './types'

export interface TeamworkConformanceOptions {
  cwd: string
  name?: string
}

export interface TeamworkConformanceEvidence {
  step: string
  detail: string
}

export interface TeamworkConformanceResult {
  ok: boolean
  runtime: string
  sessionId?: string
  evidence: TeamworkConformanceEvidence[]
}

/**
 * Runtime-conformance exercise. It proves lifecycle semantics without needing a
 * model response: spawn, steering, inspection, stop, pickup, and the first
 * post-pickup turn. Evidence ordering is deterministic and never wall-clock based.
 */
export async function runTeamworkConformance(runtime: TeamworkRuntime, options: TeamworkConformanceOptions): Promise<TeamworkConformanceResult> {
  const evidence: TeamworkConformanceEvidence[] = []
  const name = options.name ?? 'teamwork-conformance'
  let agent: TeamworkAgentHandle | undefined
  const record = (step: string, detail: string): void => {
    evidence.push({ step, detail })
  }
  const requireState = async (handle: TeamworkAgentHandle, expected: string[], step: string): Promise<string> => {
    const inspected = await runtime.inspect(handle)
    if (!expected.includes(inspected.state)) throw new Error(`${step}: expected state ${expected.join('|')}, got ${inspected.state}`)
    record(step, inspected.state)
    return inspected.state
  }

  try {
    agent = await runtime.spawn({
      name,
      cwd: options.cwd,
      prompt: 'conformance: start the coordinator standing loop',
    })
    record('spawn', agent.sessionId)
    await requireState(agent, ['idle', 'running'], 'initial inspect')

    const steering = await runtime.send(agent, 'conformance steering: include steering-ack', 'steer')
    if (!steering.accepted) throw new Error('steering was not accepted')
    record('steering', steering.disposition)

    await runtime.stop(agent)
    await requireState(agent, ['stopped'], 'stopped inspect')

    let restartRejected = false
    try {
      await runtime.send(agent, 'this must not restart a stopped session', 'prompt')
    } catch {
      restartRejected = true
    }
    if (!restartRejected) throw new Error('send after stop did not reject; pickup must be explicit')
    record('stopped send rejected', 'explicit pickup required')

    agent = await runtime.pickup(agent, 'conformance pickup: recover from the plan Log')
    record('recovered by pickup', agent.sessionId)
    await requireState(agent, ['idle', 'running'], 'post-pickup inspect')

    const tick = await runtime.send(agent, 'conformance first post-pickup tick', 'prompt')
    if (!tick.accepted) throw new Error('first post-pickup tick was not accepted')
    record('first post-pickup tick', tick.disposition)
    await requireState(agent, ['idle', 'running'], 'final inspect')

    return { ok: true, runtime: runtime.name, sessionId: agent.sessionId, evidence }
  } catch (error) {
    record('failure', error instanceof Error ? error.message : String(error))
    return { ok: false, runtime: runtime.name, ...(agent === undefined ? {} : { sessionId: agent.sessionId }), evidence }
  } finally {
    if (agent !== undefined) {
      try {
        await runtime.stop(agent)
      } catch {
        // Cleanup is best-effort; the exercise verdict comes from evidence above.
      }
    }
  }
}
