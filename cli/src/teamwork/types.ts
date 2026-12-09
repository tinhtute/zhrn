/** Runtime-neutral control-plane contract for teamwork agents. */
export type TeamworkMessageKind = 'prompt' | 'steer' | 'follow_up'
export type TeamworkAgentState = 'running' | 'idle' | 'stopped' | 'missing'

export interface TeamworkSpawnSpec {
  name: string
  cwd: string
  prompt: string
  model?: string
  sessionId?: string
}

export interface TeamworkAgentHandle {
  runtime: string
  name: string
  cwd: string
  sessionId: string
  pid?: number
}

export interface TeamworkSendResult {
  accepted: boolean
  disposition: string
}

export interface TeamworkInspection {
  state: TeamworkAgentState
  sessionId: string
  pid?: number
  detail?: string
  /** User turns the runtime has persisted for this session; live states must report it so a dropped turn is observable. */
  turns?: number
}

export interface TeamworkRuntime {
  readonly name: string
  spawn(spec: TeamworkSpawnSpec): Promise<TeamworkAgentHandle>
  send(handle: TeamworkAgentHandle, message: string, kind: TeamworkMessageKind): Promise<TeamworkSendResult>
  inspect(handle: TeamworkAgentHandle): Promise<TeamworkInspection>
  stop(handle: TeamworkAgentHandle): Promise<void>
  pickup(handle: TeamworkAgentHandle, prompt: string): Promise<TeamworkAgentHandle>
}
