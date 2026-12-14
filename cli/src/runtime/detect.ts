import { loadProfiles, type RuntimeProfile } from './profile'

export interface Detection {
  host?: RuntimeProfile
  terminal?: RuntimeProfile
  /** Every profile whose markers matched, in runtimes.json order, so a caller can see a nested match. */
  hosts: string[]
  terminals: string[]
}

type Env = Record<string, string | undefined>
type Axis = RuntimeProfile['axis']

export class DetectError extends Error {}

const OVERRIDE: Record<Axis, string> = { host: 'ZHRN_HOST', terminal: 'ZHRN_TERMINAL' }

function matches(profile: RuntimeProfile, env: Env): boolean {
  return profile.detect.some((marker) => {
    const value = env[marker.env]
    if (value === undefined || value === '') return false
    return marker.equals === undefined || value === marker.equals
  })
}

function pick(axis: Axis, env: Env, profiles: RuntimeProfile[]): { chosen?: RuntimeProfile; matched: string[] } {
  const onAxis = profiles.filter((profile) => profile.axis === axis)
  const matched = onAxis.filter((profile) => matches(profile, env)).map((profile) => profile.name)
  const forced = env[OVERRIDE[axis]]
  if (forced !== undefined && forced !== '') {
    const chosen = onAxis.find((profile) => profile.name === forced)
    if (chosen === undefined) {
      throw new DetectError(`${OVERRIDE[axis]}=${forced} names no ${axis} profile; expected ${onAxis.map((profile) => profile.name).join(', ')}`)
    }
    return { chosen, matched }
  }
  const chosen = onAxis.find((profile) => matched.includes(profile.name))
  return chosen === undefined ? { matched } : { chosen, matched }
}

/**
 * Detection reads environment markers only. Host and terminal are separate axes because they nest
 * (T3 runs Claude Code, which can run inside rex). A worker inherits its controller's environment, so
 * runtimes.json lists inner hosts first and the first match wins; ZHRN_HOST and ZHRN_TERMINAL override.
 */
export function detect(env: Env, profiles: RuntimeProfile[] = loadProfiles()): Detection {
  const host = pick('host', env, profiles)
  const terminal = pick('terminal', env, profiles)
  return {
    ...(host.chosen === undefined ? {} : { host: host.chosen }),
    ...(terminal.chosen === undefined ? {} : { terminal: terminal.chosen }),
    hosts: host.matched,
    terminals: terminal.matched,
  }
}
