import runtimesJson from './runtimes.json'

/** The host-specific operations every runtime profile states; `unsupported: <why>` is a valid value. */
export const RUNTIME_OPS = ['spawn', 'send', 'inspect', 'stop', 'pickup', 'background', 'isolation', 'read_only', 'tick', 'pr_wait'] as const
export type RuntimeOp = (typeof RUNTIME_OPS)[number]

export interface DetectMarker {
  env: string
  equals?: string
}

export interface RuntimeProfile {
  name: string
  /** host: the agent harness the session runs in; terminal: the multiplexer around it. */
  axis: 'host' | 'terminal'
  /** code: a TeamworkRuntime adapter exists for `zhrn teamwork conformance --runtime`; profile: rules only. */
  kind: 'code' | 'profile'
  /** Any one marker matches. List order is detection priority within an axis. */
  detect: DetectMarker[]
  ops: Record<RuntimeOp, string>
}

function fail(field: string, rule: string): never {
  throw new Error(`runtimes.json: ${field}: ${rule}`)
}

const isText = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0

/** Validates profile data: the embedded object, or JSON text (tests and future overrides). */
export function parseProfiles(input: unknown): RuntimeProfile[] {
  const parsed: unknown = typeof input === 'string' ? JSON.parse(input) : input
  const root = (typeof parsed === 'object' && parsed !== null ? parsed : {}) as { version?: unknown; runtimes?: unknown }
  if (root.version !== 1) fail('version', 'must be 1')
  if (!Array.isArray(root.runtimes)) fail('runtimes', 'must be an array')
  const seen = new Set<string>()
  return root.runtimes.map((entry: unknown, index: number): RuntimeProfile => {
    const raw = (typeof entry === 'object' && entry !== null ? entry : {}) as Record<string, unknown>
    if (!isText(raw.name)) fail(`runtimes[${index}].name`, 'must be a non-empty string')
    const name = raw.name
    if (seen.has(name)) fail('runtimes', `duplicate runtime ${name}`)
    seen.add(name)
    if (raw.axis !== 'host' && raw.axis !== 'terminal') fail(`${name}: axis`, 'must be host or terminal')
    if (raw.kind !== 'code' && raw.kind !== 'profile') fail(`${name}: kind`, 'must be code or profile')
    if (!Array.isArray(raw.detect) || raw.detect.length === 0) fail(`${name}: detect`, 'must list at least one marker')
    const detect = raw.detect.map((marker: unknown, at: number): DetectMarker => {
      const m = (typeof marker === 'object' && marker !== null ? marker : {}) as Record<string, unknown>
      if (!isText(m.env)) fail(`${name}: detect[${at}].env`, 'must be a non-empty string')
      if (m.equals !== undefined && !isText(m.equals)) fail(`${name}: detect[${at}].equals`, 'must be a non-empty string when present')
      return m.equals === undefined ? { env: m.env } : { env: m.env, equals: m.equals as string }
    })
    const rawOps = (typeof raw.ops === 'object' && raw.ops !== null ? raw.ops : {}) as Record<string, unknown>
    for (const key of Object.keys(rawOps)) if (!(RUNTIME_OPS as readonly string[]).includes(key)) fail(`${name}: ops.${key}`, 'is not a known op')
    const ops = {} as Record<RuntimeOp, string>
    for (const op of RUNTIME_OPS) {
      const value = rawOps[op]
      if (!isText(value)) fail(`${name}: ops.${op}`, 'must be a non-empty string (write unsupported: <why> when the host has none)')
      ops[op] = value
    }
    return { name, axis: raw.axis, kind: raw.kind, detect, ops }
  })
}

let cached: RuntimeProfile[] | undefined

/** The embedded profiles, parsed once. */
export function loadProfiles(): RuntimeProfile[] {
  cached ??= parseProfiles(runtimesJson)
  return cached
}
