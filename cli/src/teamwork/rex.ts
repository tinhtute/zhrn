import { randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { STUB_AGENT } from './herdr'
import type {
  TeamworkAgentHandle,
  TeamworkInspection,
  TeamworkMessageKind,
  TeamworkRuntime,
  TeamworkSendResult,
  TeamworkSpawnSpec,
} from './types'

type Env = Record<string, string | undefined>

const SAFE_SESSION = /^[A-Za-z0-9._-]+$/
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
    if (this.live.has(sessionId)) throw new Error(`rex: session ${sessionId} is already running`)
    if (this.agentCmd === STUB_AGENT && !existsSync(STUB_AGENT)) throw new Error('rex: no stub agent in this build; pass --agent-cmd')
    const args = ['new', `zhrn-${spec.name}-${sessionId}`, '--cwd', spec.cwd, '--shell', 'none', '--env', `ZHRN_STUB_SESSION=${sessionId}`, '--json', '--', this.agentCmd, spec.prompt]
    const result = await rex(this.bin, args, this.env, this.timeoutMs)
    if (result.code !== 0) throw failed(args, result)
    let created: { session_id?: unknown; initial_windows?: { block_ids?: unknown[] }[] } = {}
    try {
      created = JSON.parse(result.stdout) as typeof created
    } catch {
      // handled below: no session or block id
    }
    const rexSession = typeof created.session_id === 'string' ? created.session_id : undefined
    const block = created.initial_windows?.[0]?.block_ids?.[0]
    if (typeof block !== 'string') {
      if (rexSession !== undefined) await rex(this.bin, ['kill', rexSession], this.env, this.timeoutMs).catch(() => undefined)
      throw new Error(`rex new printed no block id: ${result.stdout.trim().slice(0, 200)}`)
    }
    if (rexSession === undefined) throw new Error(`rex new printed no session id: ${result.stdout.trim().slice(0, 200)}`)
    this.live.set(sessionId, { rexSession, block })
    this.stopped.delete(sessionId)
    return { runtime: this.name, name: spec.name, cwd: spec.cwd, sessionId }
  }

  async send(handle: TeamworkAgentHandle, message: string, _kind: TeamworkMessageKind): Promise<TeamworkSendResult> {
    const live = this.live.get(handle.sessionId)
    if (live === undefined) {
      const why = this.stopped.has(handle.sessionId) ? 'is stopped' : 'is not running in this controller'
      throw new Error(`rex session ${handle.sessionId} ${why}; use pickup`)
    }
    const args = ['send', '-b', live.block, '--', `${message.replace(/\r?\n/g, ' ')}\r`]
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

  /** The agent exited: rex keeps its session, so kill it, and forget the block. */
  private async forget(sessionId: string, live: LiveBlock): Promise<void> {
    this.live.delete(sessionId)
    await rex(this.bin, ['kill', live.rexSession], this.env, this.timeoutMs).catch(() => undefined)
  }

  private turns(handle: TeamworkAgentHandle): number {
    const file = join(handle.cwd, '.zhrn-stub', `${handle.sessionId}.turns`)
    if (!existsSync(file)) return 0
    return readFileSync(file, 'utf8').split('\n').filter((line) => line !== '').length
  }
}
