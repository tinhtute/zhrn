import type { TeamworkAgentHandle, TeamworkRuntime } from './types'

export interface TeamworkConformanceOptions {
  cwd: string
  name?: string
  turnTimeoutMs?: number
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
 * post-pickup turn. The pickup prompt is that turn, so the exercise does not race
 * a still-running recovery turn with another prompt. Evidence ordering is deterministic.
 * The spawn prompt and the steer carry line breaks and control characters (HOSTILE): each must
 * persist as exactly one turn and leave the agent live, so a runtime that types text into a
 * terminal cannot split it, run part of it as a shell command, or let ^C kill the agent.
 */
const HOSTILE = '\r\n\u0003\u0015 still one turn'
/** Long enough for a split second turn to land before the exact count is read. */
const SETTLE_MS = 250

export async function runTeamworkConformance(runtime: TeamworkRuntime, options: TeamworkConformanceOptions): Promise<TeamworkConformanceResult> {
  const evidence: TeamworkConformanceEvidence[] = []
  const name = options.name ?? 'teamwork-conformance'
  let agent: TeamworkAgentHandle | undefined
  const record = (step: string, detail: string): void => {
    evidence.push({ step, detail })
  }
  const inspectLive = async (handle: TeamworkAgentHandle, step: string) => {
    const inspected = await runtime.inspect(handle)
    if (inspected.state !== 'idle' && inspected.state !== 'running') throw new Error(`${step}: expected state idle|running, got ${inspected.state}`)
    if (typeof inspected.turns !== 'number') throw new Error(`${step}: runtime did not report persisted turns`)
    return inspected
  }
  const requireLive = async (handle: TeamworkAgentHandle, step: string): Promise<number> => {
    const inspected = await inspectLive(handle, step)
    record(step, `${inspected.state} turns=${inspected.turns}`)
    return inspected.turns as number
  }
  const settle = async (): Promise<void> => await new Promise((resolve) => setTimeout(resolve, SETTLE_MS))
  const waitForTurns = async (handle: TeamworkAgentHandle, minimum: number, step: string): Promise<number> => {
    const deadline = Date.now() + (options.turnTimeoutMs ?? 10_000)
    let last = 0
    for (;;) {
      const inspected = await inspectLive(handle, step)
      last = inspected.turns as number
      if (last >= minimum) return last
      if (Date.now() >= deadline) throw new Error(`${step}: expected at least ${minimum} persisted turns, got ${last}`)
      await new Promise((resolve) => setTimeout(resolve, 25))
    }
  }

  try {
    agent = await runtime.spawn({
      name,
      cwd: options.cwd,
      prompt: `conformance: start the coordinator standing loop${HOSTILE}`,
    })
    record('spawn', agent.sessionId)
    // The spawn prompt must be persisted first, or a late one could stand in for a dropped steer.
    await waitForTurns(agent, 1, 'initial inspect')
    await settle()
    const initialTurns = await requireLive(agent, 'initial inspect')
    if (initialTurns !== 1) throw new Error(`initial inspect: a spawn prompt with line breaks and control characters must persist exactly 1 turn, got ${initialTurns}`)

    const steering = await runtime.send(agent, `conformance steering: include steering-ack${HOSTILE}`, 'steer')
    if (!steering.accepted) throw new Error('steering was not accepted')
    let turnsBeforePickup = initialTurns
    if (steering.disposition !== 'handled') {
      await waitForTurns(agent, initialTurns + 1, 'steering')
      await settle()
      turnsBeforePickup = (await inspectLive(agent, 'steering')).turns as number
      const added = turnsBeforePickup - initialTurns
      if (added !== 1) throw new Error(`steering: a steer with line breaks and control characters must persist exactly 1 turn, got ${added}`)
    }
    record('steering', `${steering.disposition} turns=${turnsBeforePickup}${steering.disposition === 'handled' ? ' (persistence not observed)' : ''}`)

    await runtime.stop(agent)
    const stopped = await runtime.inspect(agent)
    if (stopped.state !== 'stopped') throw new Error(`stopped inspect: expected state stopped, got ${stopped.state}`)
    record('stopped inspect', stopped.state)

    let restartRejected = false
    try {
      await runtime.send(agent, 'this must not restart a stopped session', 'prompt')
    } catch (error) {
      // Only the explicit refusal counts; a timeout or crash is not proof that pickup is required.
      if (!(error instanceof Error && /use pickup/.test(error.message))) throw error
      restartRejected = true
    }
    if (!restartRejected) throw new Error('send after stop did not reject; pickup must be explicit')
    record('stopped send rejected', 'explicit pickup required')
    // A runtime that persisted the refused send would otherwise let it stand in for the pickup prompt.
    const afterRefusal = await runtime.inspect(agent)
    if (typeof afterRefusal.turns === 'number' && afterRefusal.turns > turnsBeforePickup) turnsBeforePickup = afterRefusal.turns

    agent = await runtime.pickup(agent, 'conformance pickup: recover from the plan Log')
    record('recovered by pickup', agent.sessionId)
    // Persisted pre-pickup turns + the pickup prompt: a pickup that drops its prompt leaves the count short.
    const finalTurns = await requireLive(agent, 'final inspect')
    if (finalTurns < turnsBeforePickup + 1) throw new Error(`first post-pickup turn: expected at least ${turnsBeforePickup + 1} persisted turns, got ${finalTurns}`)
    record('first post-pickup turn', `persisted turns ${turnsBeforePickup} -> ${finalTurns}`)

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
