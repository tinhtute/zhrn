import { loadProfiles, type RuntimeProfile } from './profile'

export interface Detection {
  host?: RuntimeProfile
  terminal?: RuntimeProfile
}

type Env = Record<string, string | undefined>

function matches(profile: RuntimeProfile, env: Env): boolean {
  return profile.detect.some((marker) => {
    const value = env[marker.env]
    if (value === undefined || value === '') return false
    return marker.equals === undefined || value === marker.equals
  })
}

/**
 * Detection reads environment markers only. Host and terminal are separate axes because they nest
 * (T3 runs Claude Code, which can run inside rex); within an axis the first profile in runtimes.json wins.
 */
export function detect(env: Env, profiles: RuntimeProfile[] = loadProfiles()): Detection {
  const host = profiles.find((profile) => profile.axis === 'host' && matches(profile, env))
  const terminal = profiles.find((profile) => profile.axis === 'terminal' && matches(profile, env))
  return { ...(host === undefined ? {} : { host }), ...(terminal === undefined ? {} : { terminal }) }
}
