import { randomUUID } from 'node:crypto'
import { execFile, spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type {
  TeamworkAgentHandle,
  TeamworkInspection,
  TeamworkMessageKind,
  TeamworkRuntime,
  TeamworkSendResult,
  TeamworkSpawnSpec,
} from './types'

type Env = Record<string, string | undefined>

/** The deterministic stand-in agent; a compiled zhrn has no tests/ tree, so --agent-cmd is then required. */
export const STUB_AGENT = resolve(import.meta.dir, '..', '..', 'tests', 'fixtures', 'stub-agent')
const SAFE_SESSION = /^[A-Za-z0-9._-]+$/

export interface HerdrRuntimeOptions {
  herdrBin?: string
  /** The agent command typed into the pane; it must append each prompt to .zhrn-stub/<session>.turns, as the stub does. */
  agentCmd?: string
  /** Environment for herdr calls: withPrivateHerdrServer's, so the owner's server is never reached. */
  env?: Env
  commandTimeoutMs?: number
  /** How long pickup waits for the agent to persist its pickup prompt. */
  turnTimeoutMs?: number
}

interface LivePane {
  workspaceId: string
  paneId: string
  terminalId: string
}

const quote = (value: string): string => `'${value.replace(/'/g, `'\\''`)}'`

function herdr(bin: string, args: string[], env: Env, timeoutMs: number): Promise<Record<string, unknown>> {
  return new Promise((resolvePromise, reject) => {
    execFile(bin, args, { env: env as NodeJS.ProcessEnv, timeout: timeoutMs, encoding: 'utf8' }, (error, stdout, stderr) => {
      if (error !== null) {
        reject(new Error(`herdr ${args.slice(0, 2).join(' ')} failed: ${(stderr || error.message).trim()}`))
        return
      }
      if (stdout.trim() === '') {
        resolvePromise({})
        return
      }
      try {
        const parsed = JSON.parse(stdout) as { result?: Record<string, unknown> }
        resolvePromise(parsed.result ?? {})
      } catch {
        reject(new Error(`herdr ${args.slice(0, 2).join(' ')} printed no JSON: ${stdout.trim().slice(0, 200)}`))
      }
    })
  })
}

/**
 * TeamworkRuntime over herdr panes. Each agent gets its own workspace (`workspace create --no-focus`);
 * the agent command is typed into its root pane, later prompts are typed as lines (`pane run`), liveness
 * is the pane's terminal id in `pane list`, and stop closes the workspace. Turns come from the agent's
 * turn file, so they survive stop and pickup. Pane-level, so it runs any command, not only herdr agent kinds.
 */
export class HerdrTeamworkRuntime implements TeamworkRuntime {
  readonly name = 'herdr'
  private readonly bin: string
  private readonly agentCmd: string
  private readonly env: Env
  private readonly timeoutMs: number
  private readonly turnTimeoutMs: number
  private readonly live = new Map<string, LivePane>()
  private readonly stopped = new Set<string>()

  constructor(options: HerdrRuntimeOptions = {}) {
    this.bin = options.herdrBin ?? 'herdr'
    this.agentCmd = options.agentCmd ?? STUB_AGENT
    this.env = options.env ?? process.env
    this.timeoutMs = options.commandTimeoutMs ?? 5000
    this.turnTimeoutMs = options.turnTimeoutMs ?? 10_000
  }

  async spawn(spec: TeamworkSpawnSpec): Promise<TeamworkAgentHandle> {
    const sessionId = spec.sessionId ?? `herdr-${randomUUID().slice(0, 8)}`
    if (!SAFE_SESSION.test(sessionId)) throw new Error(`herdr: session id must match ${SAFE_SESSION.source}: ${sessionId}`)
    if (this.live.has(sessionId)) throw new Error(`herdr: session ${sessionId} is already running`)
    if (this.agentCmd === STUB_AGENT && !existsSync(STUB_AGENT)) throw new Error('herdr: no stub agent in this build; pass --agent-cmd')
    const created = await herdr(this.bin, ['workspace', 'create', '--cwd', spec.cwd, '--label', `zhrn-${spec.name}-${sessionId}`, '--no-focus'], this.env, this.timeoutMs)
    const pane = created.root_pane as { pane_id?: string; terminal_id?: string; workspace_id?: string } | undefined
    if (pane?.pane_id === undefined || pane.terminal_id === undefined || pane.workspace_id === undefined) {
      throw new Error('herdr workspace create returned no root pane')
    }
    this.live.set(sessionId, { workspaceId: pane.workspace_id, paneId: pane.pane_id, terminalId: pane.terminal_id })
    this.stopped.delete(sessionId)
    const command = `ZHRN_STUB_SESSION=${sessionId} ${quote(this.agentCmd)} ${quote(spec.prompt)}`
    await herdr(this.bin, ['pane', 'run', pane.pane_id, command], this.env, this.timeoutMs)
    return { runtime: this.name, name: spec.name, cwd: spec.cwd, sessionId }
  }

  async send(handle: TeamworkAgentHandle, message: string, _kind: TeamworkMessageKind): Promise<TeamworkSendResult> {
    const pane = this.live.get(handle.sessionId)
    if (pane === undefined) {
      const why = this.stopped.has(handle.sessionId) ? 'is stopped' : 'is not running in this controller'
      throw new Error(`herdr session ${handle.sessionId} ${why}; use pickup`)
    }
    await herdr(this.bin, ['pane', 'run', pane.paneId, message.replace(/\r?\n/g, ' ')], this.env, this.timeoutMs)
    return { accepted: true, disposition: 'typed' }
  }

  async inspect(handle: TeamworkAgentHandle): Promise<TeamworkInspection> {
    const turns = this.turns(handle)
    const pane = this.live.get(handle.sessionId)
    if (pane !== undefined) {
      const listed = await herdr(this.bin, ['pane', 'list', '--workspace', pane.workspaceId], this.env, this.timeoutMs)
      const panes = (listed.panes as { terminal_id?: string }[] | undefined) ?? []
      if (panes.some((entry) => entry.terminal_id === pane.terminalId)) {
        return { state: 'running', sessionId: handle.sessionId, detail: `pane ${pane.paneId}`, turns }
      }
      this.live.delete(handle.sessionId)
      return { state: 'missing', sessionId: handle.sessionId, detail: `pane ${pane.paneId} is gone`, turns }
    }
    return { state: this.stopped.has(handle.sessionId) ? 'stopped' : 'missing', sessionId: handle.sessionId, turns }
  }

  async stop(handle: TeamworkAgentHandle): Promise<void> {
    const pane = this.live.get(handle.sessionId)
    if (pane === undefined) return
    await herdr(this.bin, ['workspace', 'close', pane.workspaceId], this.env, this.timeoutMs)
    this.live.delete(handle.sessionId)
    this.stopped.add(handle.sessionId)
  }

  async pickup(handle: TeamworkAgentHandle, prompt: string): Promise<TeamworkAgentHandle> {
    if (this.live.has(handle.sessionId)) throw new Error(`herdr session ${handle.sessionId} is still running; stop it before pickup`)
    const before = this.turns(handle)
    const picked = await this.spawn({ name: handle.name, cwd: handle.cwd, prompt, sessionId: handle.sessionId })
    // Pickup returns once the pickup prompt is a persisted turn, as the contract's first post-pickup turn requires.
    const deadline = Date.now() + this.turnTimeoutMs
    while (this.turns(picked) <= before) {
      if (Date.now() >= deadline) throw new Error(`herdr session ${handle.sessionId}: the pickup prompt was not persisted within ${this.turnTimeoutMs} ms`)
      await new Promise((wait) => setTimeout(wait, 25))
    }
    return picked
  }

  private turns(handle: TeamworkAgentHandle): number {
    const file = join(handle.cwd, '.zhrn-stub', `${handle.sessionId}.turns`)
    if (!existsSync(file)) return 0
    return readFileSync(file, 'utf8').split('\n').filter((line) => line !== '').length
  }
}

export interface PrivateServerOptions {
  herdrBin?: string
  baseEnv?: Env
  readyTimeoutMs?: number
}

/**
 * Runs fn against a herdr server of its own: a short XDG_CONFIG_HOME under /tmp (a long socket path fails),
 * with every HERDR_* variable dropped so a run inside herdr never reaches the owner's server. The server is
 * stopped and its directory removed afterwards, whatever fn does.
 */
export async function withPrivateHerdrServer<T>(options: PrivateServerOptions, fn: (env: Env) => Promise<T>): Promise<T> {
  const bin = options.herdrBin ?? 'herdr'
  const dir = mkdtempSync('/tmp/zh-')
  const env: Env = Object.fromEntries(Object.entries(options.baseEnv ?? process.env).filter(([key]) => !key.startsWith('HERDR_')))
  env.XDG_CONFIG_HOME = dir
  const server = spawn(bin, ['server'], { env: env as NodeJS.ProcessEnv, stdio: 'ignore' })
  const exited = new Promise<void>((resolveExit) => server.once('exit', () => resolveExit()))
  server.once('error', () => {})
  try {
    const deadline = Date.now() + (options.readyTimeoutMs ?? 5000)
    for (;;) {
      try {
        await herdr(bin, ['workspace', 'list'], env, 2000)
        break
      } catch (error) {
        if (Date.now() >= deadline) throw new Error(`herdr server did not start: ${error instanceof Error ? error.message : String(error)}`)
        await new Promise((wait) => setTimeout(wait, 50))
      }
    }
    return await fn(env)
  } finally {
    try {
      await herdr(bin, ['server', 'stop'], env, 5000)
    } catch {
      server.kill('SIGTERM')
    }
    await Promise.race([exited, new Promise((wait) => setTimeout(wait, 3000))])
    if (server.exitCode === null && server.signalCode === null) server.kill('SIGKILL')
    rmSync(dir, { recursive: true, force: true })
  }
}
