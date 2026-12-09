import type {
  TeamworkAgentHandle,
  TeamworkInspection,
  TeamworkMessageKind,
  TeamworkRuntime,
  TeamworkSendResult,
  TeamworkSpawnSpec,
} from './types'

interface MockRecord {
  state: 'idle' | 'stopped'
  transcript: string[]
  pickups: number
}

/** Deterministic in-memory runtime used by the conformance exercise. */
export class MockTeamworkRuntime implements TeamworkRuntime {
  readonly name = 'mock'
  private readonly records = new Map<string, MockRecord>()
  private sequence = 0

  async spawn(spec: TeamworkSpawnSpec): Promise<TeamworkAgentHandle> {
    const sessionId = spec.sessionId ?? `mock-${++this.sequence}`
    if (this.records.has(sessionId)) throw new Error(`mock agent ${sessionId} already exists; use pickup`)
    this.records.set(sessionId, { state: 'idle', transcript: [spec.prompt], pickups: 0 })
    return { runtime: this.name, name: spec.name, cwd: spec.cwd, sessionId }
  }

  async send(handle: TeamworkAgentHandle, message: string, kind: TeamworkMessageKind): Promise<TeamworkSendResult> {
    const record = this.requireRecord(handle)
    if (record.state === 'stopped') throw new Error(`mock agent ${handle.sessionId} is stopped; use pickup`)
    record.transcript.push(`${kind}: ${message}`)
    return { accepted: true, disposition: kind === 'prompt' ? 'started' : 'queued' }
  }

  async inspect(handle: TeamworkAgentHandle): Promise<TeamworkInspection> {
    const record = this.records.get(handle.sessionId)
    if (record === undefined) return { state: 'missing', sessionId: handle.sessionId }
    return { state: record.state, sessionId: handle.sessionId, turns: record.transcript.length, detail: `transcripts=${record.transcript.length} pickups=${record.pickups}` }
  }

  async stop(handle: TeamworkAgentHandle): Promise<void> {
    this.requireRecord(handle).state = 'stopped'
  }

  async pickup(handle: TeamworkAgentHandle, prompt: string): Promise<TeamworkAgentHandle> {
    const record = this.requireRecord(handle)
    if (record.state !== 'stopped') throw new Error(`mock agent ${handle.sessionId} is not stopped`)
    record.state = 'idle'
    record.pickups += 1
    record.transcript.push(`pickup: ${prompt}`)
    return { ...handle }
  }

  transcript(handle: TeamworkAgentHandle): string[] {
    return [...this.requireRecord(handle).transcript]
  }

  private requireRecord(handle: TeamworkAgentHandle): MockRecord {
    const record = this.records.get(handle.sessionId)
    if (record === undefined) throw new Error(`unknown mock agent ${handle.sessionId}`)
    return record
  }
}
