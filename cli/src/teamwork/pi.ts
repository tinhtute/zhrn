import { randomUUID } from 'node:crypto'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import type {
  TeamworkAgentHandle,
  TeamworkInspection,
  TeamworkMessageKind,
  TeamworkRuntime,
  TeamworkSendResult,
  TeamworkSpawnSpec,
} from './types'

type JsonRecord = Record<string, unknown>

interface PendingCommand {
  resolve: (value: JsonRecord) => void
  reject: (reason: Error) => void
  timer: ReturnType<typeof setTimeout>
}

class PiRpcProcess {
  readonly child: ChildProcessWithoutNullStreams
  private buffer = ''
  private nextId = 0
  private readonly pending = new Map<string, PendingCommand>()
  private busy = false
  private exited = false
  private stderrText = ''

  constructor(args: string[], cwd: string) {
    this.child = spawn(args[0] as string, args.slice(1), {
      cwd,
      env: process.env,
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    this.child.stdout.setEncoding('utf8')
    this.child.stderr.setEncoding('utf8')
    this.child.stdout.on('data', (chunk: string) => this.accept(chunk))
    this.child.stderr.on('data', (chunk: string) => {
      this.stderrText = (this.stderrText + chunk).slice(-4096)
    })
    this.child.on('error', (cause) => {
      this.exited = true
      this.rejectPending(new Error(`pi RPC process failed to launch: ${cause.message}`))
    })
    this.child.stdin.on('error', () => {
      // Broken stdin is reported through the child error/exit path.
    })
    this.child.on('exit', () => {
      this.exited = true
      this.rejectPending(new Error(`pi RPC process exited${this.stderrText ? `: ${this.stderrText.trim()}` : ''}`))
    })
  }

  get pid(): number | undefined {
    return this.child.pid
  }

  get isExited(): boolean {
    return this.exited
  }

  get isBusy(): boolean {
    return this.busy && !this.exited
  }

  async command(type: string, fields: JsonRecord = {}, timeoutMs = 5000): Promise<JsonRecord> {
    if (this.exited) throw new Error('pi RPC process already exited')
    const id = `zhrn-${++this.nextId}`
    const command = { id, type, ...fields }
    const response = new Promise<JsonRecord>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`pi RPC command ${type} timed out`))
      }, timeoutMs)
      this.pending.set(id, { resolve, reject, timer })
    })
    try {
      this.child.stdin.write(`${JSON.stringify(command)}\n`)
    } catch (error) {
      const pending = this.pending.get(id)
      if (pending !== undefined) clearTimeout(pending.timer)
      this.pending.delete(id)
      throw error
    }
    const record = await response
    if (record.success !== true) {
      throw new Error(`pi RPC command ${type} failed: ${String(record.error ?? 'unknown error')}`)
    }
    return record
  }

  async shutdown(): Promise<void> {
    if (this.exited) return
    try {
      this.child.stdin.end()
    } catch {
      // Already closing.
    }
    if (await this.waitForExit(1500)) return
    this.child.kill('SIGTERM')
    if (await this.waitForExit(1500)) return
    this.child.kill('SIGKILL')
    await this.waitForExit(1500)
  }

  private async waitForExit(timeoutMs: number): Promise<boolean> {
    if (this.exited) return true
    return await new Promise<boolean>((resolve) => {
      const onExit = (): void => {
        clearTimeout(timer)
        resolve(true)
      }
      const timer = setTimeout(() => {
        this.child.off('exit', onExit)
        resolve(false)
      }, timeoutMs)
      this.child.once('exit', onExit)
    })
  }

  private rejectPending(error: Error): void {
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer)
      pending.reject(error)
    }
    this.pending.clear()
  }

  private accept(chunk: string): void {
    this.buffer += chunk
    for (;;) {
      const newline = this.buffer.indexOf('\n')
      if (newline < 0) return
      const line = this.buffer.slice(0, newline).replace(/\r$/, '')
      this.buffer = this.buffer.slice(newline + 1)
      if (line.trim() === '') continue
      let record: JsonRecord
      try {
        record = JSON.parse(line) as JsonRecord
      } catch {
        continue
      }
      this.acceptRecord(record)
    }
  }

  private acceptRecord(record: JsonRecord): void {
    if (record.type === 'agent_start') this.busy = true
    if (record.type === 'agent_settled') this.busy = false
    if (record.type !== 'response') return
    const id = typeof record.id === 'string' ? record.id : undefined
    if (id === undefined) return
    const pending = this.pending.get(id)
    if (pending === undefined) return
    clearTimeout(pending.timer)
    this.pending.delete(id)
    pending.resolve(record)
  }
}

export interface PiTeamworkRuntimeOptions {
  piBin?: string
  commandTimeoutMs?: number
}

/**
 * pi-mono adapter. Pi sessions are resumable by session id; a stopped or lost
 * RPC process is picked up by starting Pi again with the same session id.
 * This adapter controls live children it spawned in the current host process.
 */
export class PiTeamworkRuntime implements TeamworkRuntime {
  readonly name = 'pi'
  private readonly piBin: string
  private readonly commandTimeoutMs: number
  private readonly sessions = new Map<string, PiRpcProcess>()
  private readonly stopped = new Set<string>()

  constructor(options: PiTeamworkRuntimeOptions = {}) {
    this.piBin = options.piBin ?? 'pi'
    this.commandTimeoutMs = options.commandTimeoutMs ?? 5000
  }

  async spawn(spec: TeamworkSpawnSpec): Promise<TeamworkAgentHandle> {
    const sessionId = spec.sessionId ?? `teamwork-${randomUUID()}`
    if (!PI_SESSION_ID.test(sessionId)) throw new Error(`pi session id ${JSON.stringify(sessionId)} must be letters, digits, '.', '_' or '-', starting and ending with a letter or digit`)
    const handle: TeamworkAgentHandle = {
      runtime: this.name,
      name: spec.name,
      cwd: spec.cwd,
      sessionId,
    }
    const key = keyOf(handle)
    const live = this.sessions.get(key)
    if (live !== undefined && !live.isExited) throw new Error(`pi agent ${sessionId} is already running`)
    if (this.stopped.has(key)) throw new Error(`pi agent ${sessionId} is stopped; use pickup`)
    const process = this.start(handle, spec.model)
    try {
      await process.command('prompt', { message: spec.prompt }, this.commandTimeoutMs)
    } catch (error) {
      await process.shutdown().catch(() => undefined)
      this.sessions.delete(key)
      throw error
    }
    return this.withPid(handle, process)
  }

  async send(handle: TeamworkAgentHandle, message: string, kind: TeamworkMessageKind): Promise<TeamworkSendResult> {
    const key = keyOf(handle)
    if (this.stopped.has(key)) throw new Error(`pi agent ${handle.sessionId} is stopped; use pickup`)
    const process = this.sessions.get(key)
    if (process === undefined || process.isExited) throw new Error(`pi agent ${handle.sessionId} is missing; use pickup`)
    const fields: JsonRecord = kind === 'prompt' ? { message, streamingBehavior: 'followUp' } : { message }
    const response = await process.command(kind, fields, this.commandTimeoutMs)
    const data = (response.data ?? {}) as JsonRecord
    return { accepted: true, disposition: typeof data.disposition === 'string' ? data.disposition : 'accepted' }
  }

  async inspect(handle: TeamworkAgentHandle): Promise<TeamworkInspection> {
    const key = keyOf(handle)
    if (this.stopped.has(key)) return { state: 'stopped', sessionId: handle.sessionId }
    const process = this.sessions.get(key)
    if (process === undefined || process.isExited) return { state: 'missing', sessionId: handle.sessionId }
    const response = await process.command('get_state', {}, this.commandTimeoutMs)
    const data = (response.data ?? {}) as JsonRecord
    const pendingMessages = typeof data.pendingMessageCount === 'number' ? data.pendingMessageCount : 0
    const running = process.isBusy || data.isStreaming === true || data.isCompacting === true || pendingMessages > 0
    const turns = (await this.entries(process)).filter(isUserMessageEntry).length
    return {
      state: running ? 'running' : 'idle',
      sessionId: handle.sessionId,
      turns,
      ...(process.pid === undefined ? {} : { pid: process.pid }),
    }
  }

  async stop(handle: TeamworkAgentHandle): Promise<void> {
    const key = keyOf(handle)
    const process = this.sessions.get(key)
    if (process !== undefined && !process.isExited) {
      try {
        await process.command('abort', {}, this.commandTimeoutMs)
      } catch {
        // Abort is best-effort; EOF/SIGTERM still stops the controller process.
      }
      await process.shutdown()
    }
    this.sessions.delete(key)
    this.stopped.add(key)
  }

  async pickup(handle: TeamworkAgentHandle, prompt: string): Promise<TeamworkAgentHandle> {
    const key = keyOf(handle)
    const live = this.sessions.get(key)
    if (live !== undefined && !live.isExited) throw new Error(`pi agent ${handle.sessionId} is still running`)
    const process = this.start(handle)
    try {
      await this.verifyRestored(process)
      await process.command('prompt', { message: prompt }, this.commandTimeoutMs)
    } catch (error) {
      await process.shutdown().catch(() => undefined)
      this.sessions.delete(key)
      this.stopped.add(key)
      throw error
    }
    this.stopped.delete(key)
    return this.withPid(handle, process)
  }

  private async entries(process: PiRpcProcess): Promise<unknown[]> {
    const response = await process.command('get_entries', {}, this.commandTimeoutMs)
    const data = (response.data ?? {}) as JsonRecord
    return Array.isArray(data.entries) ? data.entries : []
  }

  private async verifyRestored(process: PiRpcProcess): Promise<void> {
    if (!(await this.entries(process)).some(isUserMessageEntry)) throw new Error('pi pickup did not restore prior session entries')
  }

  private start(handle: TeamworkAgentHandle, model?: string): PiRpcProcess {
    const args = [this.piBin, '--mode', 'rpc', '--session-id', handle.sessionId, '--name', handle.name]
    if (model !== undefined) args.push('--model', model)
    const process = new PiRpcProcess(args, handle.cwd)
    this.sessions.set(keyOf(handle), process)
    return process
  }

  private withPid(handle: TeamworkAgentHandle, process: PiRpcProcess): TeamworkAgentHandle {
    return process.pid === undefined ? { ...handle } : { ...handle, pid: process.pid }
  }
}

/** Pi's --session-id shape (pi cli.md): letters, digits, '.', '_' or '-', alphanumeric at both ends. */
const PI_SESSION_ID = /^[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?$/

function keyOf(handle: TeamworkAgentHandle): string {
  return `${handle.cwd}\0${handle.sessionId}`
}

function isUserMessageEntry(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false
  const entry = value as { type?: unknown; message?: unknown }
  if (entry.type !== 'message' || typeof entry.message !== 'object' || entry.message === null) return false
  return (entry.message as { role?: unknown }).role === 'user'
}
