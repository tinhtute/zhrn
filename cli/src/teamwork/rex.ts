import { randomUUID } from 'node:crypto'
import { execFile, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { oneLine, SAFE_SESSION, STUB_AGENT, stubTurns, typedLine } from './stub'
import type {
  TeamworkAgentHandle,
  TeamworkInspection,
  TeamworkMessageKind,
  TeamworkRuntime,
  TeamworkSendResult,
  TeamworkSpawnSpec,
} from './types'

type Env = Record<string, string | undefined>

/** rex exits 3 when a session or block target does not exist. */
const NOT_FOUND = 3

export interface RexRuntimeOptions {
  rexBin?: string
  /** The agent command; it must append each prompt to .zhrn-stub/<session>.turns, as the stub does. */
  agentCmd?: string
  env?: Env
  commandTimeoutMs?: number
  /** How long pickup waits for the agent to persist its pickup prompt. */
  turnTimeoutMs?: number
}

interface LiveBlock {
  rexSession: string
  block: string
}

interface RexResult {
  code: number
  stdout: string
  stderr: string
}

function rex(bin: string, args: string[], env: Env, timeoutMs: number): Promise<RexResult> {
  return new Promise((resolvePromise, reject) => {
    execFile(bin, args, { env: env as NodeJS.ProcessEnv, timeout: timeoutMs, encoding: 'utf8' }, (error, stdout, stderr) => {
      if (error === null) {
        resolvePromise({ code: 0, stdout, stderr })
        return
      }
      if (typeof error.code === 'number' && !error.killed) {
        resolvePromise({ code: error.code, stdout, stderr })
        return
      }
      reject(new Error(`rex ${args[0] ?? ''} failed: ${(stderr || error.message).trim()}`))
    })
  })
}

const failed = (args: string[], result: RexResult): Error =>
  new Error(`rex ${args.slice(0, 2).join(' ')} exited ${result.code}: ${(result.stderr || result.stdout).trim().slice(0, 200)}`)

/**
 * TeamworkRuntime over the rex CLI. Each agent gets its own rex session (`rex new --shell none`), so the
 * agent is the block's only program and no shell is left once it exits. Prompts go to the block with
 * `rex send -b <block> -- <text>` plus a carriage return; liveness is `rex block inspect` (rc 3 once the
 * block is gone); stop kills the session. rex keeps a session after its program exits, so the adapter
 * kills it when it finds the block gone. Turns come from the agent's turn file.
 */
export class RexTeamworkRuntime implements TeamworkRuntime {
  readonly name = 'rex'
  private readonly bin: string
  private readonly agentCmd: string
  private readonly env: Env
  private readonly timeoutMs: number
  private readonly turnTimeoutMs: number
  private readonly live = new Map<string, LiveBlock>()
  private readonly stopped = new Set<string>()
  /** Session id → label of each `rex new` in flight, so a concurrent spawn of the same id is refused and cleanupSync finds it. */
  private readonly starting = new Map<string, string>()

  constructor(options: RexRuntimeOptions = {}) {
    this.bin = options.rexBin ?? 'rex'
    this.agentCmd = options.agentCmd ?? STUB_AGENT
    this.env = options.env ?? process.env
    this.timeoutMs = options.commandTimeoutMs ?? 10_000
    this.turnTimeoutMs = options.turnTimeoutMs ?? 10_000
  }

  async spawn(spec: TeamworkSpawnSpec): Promise<TeamworkAgentHandle> {
    const sessionId = spec.sessionId ?? `rex-${randomUUID().slice(0, 8)}`
    if (!SAFE_SESSION.test(sessionId)) throw new Error(`rex: session id must match ${SAFE_SESSION.source}: ${sessionId}`)
    if (this.live.has(sessionId) || this.starting.has(sessionId)) throw new Error(`rex: session ${sessionId} is already running`)
    if (this.agentCmd === STUB_AGENT && !existsSync(STUB_AGENT)) throw new Error('rex: no stub agent in this build; pass --agent-cmd')
    const label = `zhrn-${spec.name}-${sessionId}`
    this.starting.set(sessionId, label)
    try {
      this.live.set(sessionId, await this.create(label, sessionId, spec))
    } finally {
      this.starting.delete(sessionId)
    }
    this.stopped.delete(sessionId)
    return { runtime: this.name, name: spec.name, cwd: spec.cwd, sessionId }
  }

  /** Runs `rex new`; on any failure after it was called, kills whatever session it made, found by its label. */
  private async create(label: string, sessionId: string, spec: TeamworkSpawnSpec): Promise<LiveBlock> {
    const args = ['new', label, '--cwd', spec.cwd, '--shell', 'none', '--env', `ZHRN_STUB_SESSION=${sessionId}`, '--json', '--', this.agentCmd, oneLine(spec.prompt)]
    let result: RexResult
    try {
      result = await rex(this.bin, args, this.env, this.timeoutMs)
    } catch (error) {
      await this.killLabel(label)
      throw error
    }
    if (result.code !== 0) {
      await this.killLabel(label)
      throw failed(args, result)
    }
    let created: { session_id?: unknown; initial_windows?: { block_ids?: unknown[] }[] } = {}
    try {
      created = JSON.parse(result.stdout) as typeof created
    } catch {
      // handled below: no session or block id
    }
    const rexSession = created.session_id
    const block = created.initial_windows?.[0]?.block_ids?.[0]
    if (typeof rexSession !== 'string' || typeof block !== 'string') {
      await this.killLabel(label)
      throw new Error(`rex new printed no ${typeof block === 'string' ? 'session' : 'block'} id: ${result.stdout.trim().slice(0, 200)}`)
    }
    return { rexSession, block }
  }

  /** Best-effort cleanup that never masks the error being reported. */
  private async killLabel(label: string): Promise<void> {
    try {
      const listed = await rex(this.bin, ['ls', '--json'], this.env, this.timeoutMs)
      if (listed.code !== 0) return
      const { sessions = [] } = JSON.parse(listed.stdout) as { sessions?: { session_id?: unknown; label?: unknown }[] }
      for (const session of sessions) {
        if (session.label === label && typeof session.session_id === 'string') await rex(this.bin, ['kill', session.session_id], this.env, this.timeoutMs)
      }
    } catch {
      // the original error names what failed
    }
  }

  /**
   * Synchronous cleanup for a signal handler, where no await runs: kills every live session, and any session an
   * in-flight `rex new` made, found by its label. Best effort; errors are swallowed.
   */
  cleanupSync(): void {
    const run = (args: string[]) => spawnSync(this.bin, args, { env: this.env as NodeJS.ProcessEnv, timeout: 3000, encoding: 'utf8' })
    for (const { rexSession } of this.live.values()) run(['kill', rexSession])
    this.live.clear()
    if (this.starting.size === 0) return
    const labels = new Set(this.starting.values())
    try {
      const { sessions = [] } = JSON.parse(run(['ls', '--json']).stdout ?? '') as { sessions?: { session_id?: unknown; label?: unknown }[] }
      for (const session of sessions) {
        if (typeof session.label === 'string' && labels.has(session.label) && typeof session.session_id === 'string') run(['kill', session.session_id])
      }
    } catch {
      // nothing listed, nothing to kill
    }
  }

  async send(handle: TeamworkAgentHandle, message: string, _kind: TeamworkMessageKind): Promise<TeamworkSendResult> {
    const live = this.live.get(handle.sessionId)
    if (live === undefined) {
      const why = this.stopped.has(handle.sessionId) ? 'is stopped' : 'is not running in this controller'
      throw new Error(`rex session ${handle.sessionId} ${why}; use pickup`)
    }
    // One line: a newline, carriage return or other control character in the text would end the line or signal the agent.
    const args = ['send', '-b', live.block, '--', `${typedLine(message, `rex session ${handle.sessionId}: the message`)}\r`]
    const result = await rex(this.bin, args, this.env, this.timeoutMs)
    if (result.code === NOT_FOUND) {
      await this.forget(handle.sessionId, live)
      throw new Error(`rex session ${handle.sessionId} has exited; use pickup`)
    }
    if (result.code !== 0) throw failed(args, result)
    return { accepted: true, disposition: 'typed' }
  }

  async inspect(handle: TeamworkAgentHandle): Promise<TeamworkInspection> {
    const turns = this.turns(handle)
    const live = this.live.get(handle.sessionId)
    if (live !== undefined) {
      const args = ['block', 'inspect', live.block, '--json']
      const result = await rex(this.bin, args, this.env, this.timeoutMs)
      if (result.code === 0) return { state: 'running', sessionId: handle.sessionId, detail: live.block, turns }
      if (result.code !== NOT_FOUND) throw failed(args, result)
      await this.forget(handle.sessionId, live)
      return { state: 'missing', sessionId: handle.sessionId, detail: `${live.block} is gone`, turns }
    }
    return { state: this.stopped.has(handle.sessionId) ? 'stopped' : 'missing', sessionId: handle.sessionId, turns }
  }

  async stop(handle: TeamworkAgentHandle): Promise<void> {
    const live = this.live.get(handle.sessionId)
    if (live === undefined) return
    const result = await rex(this.bin, ['kill', live.rexSession], this.env, this.timeoutMs)
    if (result.code !== 0 && result.code !== NOT_FOUND) throw failed(['kill', live.rexSession], result)
    this.live.delete(handle.sessionId)
    this.stopped.add(handle.sessionId)
  }

  async pickup(handle: TeamworkAgentHandle, prompt: string): Promise<TeamworkAgentHandle> {
    if (this.live.has(handle.sessionId)) throw new Error(`rex session ${handle.sessionId} is still running; stop it before pickup`)
    const before = this.turns(handle)
    const picked = await this.spawn({ name: handle.name, cwd: handle.cwd, prompt, sessionId: handle.sessionId })
    // Pickup returns once the pickup prompt is a persisted turn, as the contract's first post-pickup turn requires.
    const deadline = Date.now() + this.turnTimeoutMs
    while (this.turns(picked) <= before) {
      if (Date.now() >= deadline) throw new Error(`rex session ${handle.sessionId}: the pickup prompt was not persisted within ${this.turnTimeoutMs} ms`)
      await new Promise((wait) => setTimeout(wait, 25))
    }
    return picked
  }

  /** The agent exited: rex keeps its session, so kill it, then forget the block. A failed kill stays live and is reported. */
  private async forget(sessionId: string, live: LiveBlock): Promise<void> {
    const result = await rex(this.bin, ['kill', live.rexSession], this.env, this.timeoutMs).catch((error: Error) => ({ code: -1, stdout: '', stderr: error.message }))
    if (result.code !== 0 && result.code !== NOT_FOUND) {
      throw new Error(`rex session ${sessionId} has exited, but rex kill ${live.rexSession} failed, so the rex session is left behind: ${(result.stderr || result.stdout).trim().slice(0, 200)}`)
    }
    this.live.delete(sessionId)
  }

  private turns(handle: TeamworkAgentHandle): number {
    return stubTurns(handle.cwd, handle.sessionId)
  }
}

/**
 * Runs fn with SIGINT and SIGTERM handlers that kill the runtime's rex sessions before exiting 130 or 143, so an
 * interrupted run leaves no session on the owner's rex server. The handlers are removed afterwards.
 */
export async function withRexSignalCleanup<T>(runtime: RexTeamworkRuntime, fn: () => Promise<T>): Promise<T> {
  const onSignal = (signal: NodeJS.Signals): void => {
    runtime.cleanupSync()
    process.exit(signal === 'SIGINT' ? 130 : 143)
  }
  process.once('SIGINT', onSignal)
  process.once('SIGTERM', onSignal)
  try {
    return await fn()
  } finally {
    process.off('SIGINT', onSignal)
    process.off('SIGTERM', onSignal)
  }
}
