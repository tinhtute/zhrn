import { randomUUID } from 'node:crypto'
import { execFile, spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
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

/** A failed herdr call; `code` is herdr's JSON error code (`workspace_not_found`, `pane_not_found`) when it printed one. */
class HerdrError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message)
  }
}

const isGone = (error: unknown): boolean =>
  error instanceof HerdrError && (error.code === 'workspace_not_found' || error.code === 'pane_not_found')

function errorCode(stderr: string): string | undefined {
  try {
    const code = (JSON.parse(stderr) as { error?: { code?: unknown } }).error?.code
    return typeof code === 'string' ? code : undefined
  } catch {
    return undefined
  }
}

function herdr(bin: string, args: string[], env: Env, timeoutMs: number): Promise<Record<string, unknown>> {
  return new Promise((resolvePromise, reject) => {
    execFile(bin, args, { env: env as NodeJS.ProcessEnv, timeout: timeoutMs, encoding: 'utf8' }, (error, stdout, stderr) => {
      if (error !== null) {
        reject(new HerdrError(`herdr ${args.slice(0, 2).join(' ')} failed: ${(stderr || error.message).trim()}`, errorCode(stderr.trim())))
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
 * the agent command is typed into its root pane with `exec`, so no shell is left once the agent exits and
 * herdr closes the pane. Later prompts are typed as lines (`pane run`) only after the pane is seen alive;
 * liveness is the pane's terminal id in `pane list`, and stop closes the workspace. Turns come from the agent's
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
    // exec: the agent replaces the pane's shell, so a prompt can never reach a shell after the agent exits.
    // Built before the workspace exists, so a refused line opens no pane.
    // The pane runs a plain sh (withPrivateHerdrServer); the agent gets the owner's SHELL back.
    const shell = process.env.SHELL === undefined ? '' : `SHELL=${quote(process.env.SHELL)} `
    const command = typedLine(`exec env ${shell}ZHRN_STUB_SESSION=${sessionId} ${quote(this.agentCmd)} ${quote(oneLine(spec.prompt))}`, `herdr session ${sessionId}: the spawn line`)
    const created = await herdr(this.bin, ['workspace', 'create', '--cwd', spec.cwd, '--label', `zhrn-${spec.name}-${sessionId}`, '--no-focus'], this.env, this.timeoutMs)
    const pane = created.root_pane as { pane_id?: string; terminal_id?: string; workspace_id?: string } | undefined
    if (pane?.pane_id === undefined || pane.terminal_id === undefined || pane.workspace_id === undefined) {
      throw new Error('herdr workspace create returned no root pane')
    }
    try {
      await herdr(this.bin, ['pane', 'run', pane.pane_id, command], this.env, this.timeoutMs)
    } catch (error) {
      await herdr(this.bin, ['workspace', 'close', pane.workspace_id], this.env, this.timeoutMs).catch(() => undefined)
      throw error
    }
    this.live.set(sessionId, { workspaceId: pane.workspace_id, paneId: pane.pane_id, terminalId: pane.terminal_id })
    this.stopped.delete(sessionId)
    return { runtime: this.name, name: spec.name, cwd: spec.cwd, sessionId }
  }

  async send(handle: TeamworkAgentHandle, message: string, _kind: TeamworkMessageKind): Promise<TeamworkSendResult> {
    const pane = this.live.get(handle.sessionId)
    if (pane === undefined) {
      const why = this.stopped.has(handle.sessionId) ? 'is stopped' : 'is not running in this controller'
      throw new Error(`herdr session ${handle.sessionId} ${why}; use pickup`)
    }
    if (!(await this.alive(pane))) {
      this.live.delete(handle.sessionId)
      throw new Error(`herdr session ${handle.sessionId} has exited; use pickup`)
    }
    await herdr(this.bin, ['pane', 'run', pane.paneId, typedLine(message, `herdr session ${handle.sessionId}: the message`)], this.env, this.timeoutMs)
    return { accepted: true, disposition: 'typed' }
  }

  async inspect(handle: TeamworkAgentHandle): Promise<TeamworkInspection> {
    const turns = this.turns(handle)
    const pane = this.live.get(handle.sessionId)
    if (pane !== undefined) {
      if (await this.alive(pane)) {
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
    try {
      await herdr(this.bin, ['workspace', 'close', pane.workspaceId], this.env, this.timeoutMs)
    } catch (error) {
      if (!isGone(error)) throw error
    }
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

  /** The pane's terminal is listed; herdr closes a pane, and its last pane's workspace, when the exec'd agent exits. */
  private async alive(pane: LivePane): Promise<boolean> {
    try {
      const listed = await herdr(this.bin, ['pane', 'list', '--workspace', pane.workspaceId], this.env, this.timeoutMs)
      const panes = (listed.panes as { terminal_id?: string }[] | undefined) ?? []
      return panes.some((entry) => entry.terminal_id === pane.terminalId)
    } catch (error) {
      if (isGone(error)) return false
      throw error
    }
  }

  private turns(handle: TeamworkAgentHandle): number {
    return stubTurns(handle.cwd, handle.sessionId)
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
 * stopped and its directory removed afterwards, whatever fn does, and also on SIGINT or SIGTERM.
 */
export async function withPrivateHerdrServer<T>(options: PrivateServerOptions, fn: (env: Env) => Promise<T>): Promise<T> {
  const bin = options.herdrBin ?? 'herdr'
  const dir = mkdtempSync('/tmp/zh-')
  const env: Env = Object.fromEntries(Object.entries(options.baseEnv ?? process.env).filter(([key]) => !key.startsWith('HERDR_')))
  env.XDG_CONFIG_HOME = dir
  // herdr starts each pane with $SHELL. A plain sh with no history file and no $ENV rc keeps the typed spawn
  // lines, prompts included, out of the owner's shell history.
  env.SHELL = '/bin/sh'
  env.HISTFILE = '/dev/null'
  delete env.ENV
  const server = spawn(bin, ['server'], { env: env as NodeJS.ProcessEnv, stdio: 'ignore' })
  const exited = new Promise<void>((resolveExit) => server.once('exit', () => resolveExit()))
  server.once('error', () => {})
  const onSignal = (signal: NodeJS.Signals): void => {
    spawnSync(bin, ['server', 'stop'], { env: env as NodeJS.ProcessEnv, timeout: 3000, stdio: 'ignore' })
    if (server.exitCode === null && server.signalCode === null) server.kill('SIGKILL')
    rmSync(dir, { recursive: true, force: true })
    process.exit(signal === 'SIGINT' ? 130 : 143)
  }
  process.once('SIGINT', onSignal)
  process.once('SIGTERM', onSignal)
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
    process.off('SIGINT', onSignal)
    process.off('SIGTERM', onSignal)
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
