// fast-check properties of the repo registry (cli/src/installer/registry.ts) against a set
// model: register/unregister sequences over real directories under a fresh XDG_CONFIG_HOME,
// with a pre-rename registry folded in first. Coverage: property, sampled, real code and file system.

import { array, boolean, constantFrom, property, record, subarray } from 'fast-check'
import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type * as Registry from '../../../src/installer/registry'
import type { Prop } from '../_lib/fc'

type RegistryModule = Pick<typeof Registry, 'register' | 'unregister' | 'registered'>

const op = record({ add: boolean(), repo: constantFrom(0, 1, 2), viaLink: boolean() })

/** Three real repo dirs and a symlink to each, so canonical paths are tested, under a fresh config home. */
function world() {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'zstack-cli-formal-reg-')))
  process.env.XDG_CONFIG_HOME = join(base, 'config')
  const repos = [0, 1, 2].map((i) => {
    const dir = join(base, `r${i}`)
    mkdirSync(dir)
    symlinkSync(dir, join(base, `l${i}`))
    return dir
  })
  return { base, repos }
}

export function registryProps(m: RegistryModule): Record<string, Prop> {
  return {
    // registered() is the model set, with no duplicates, whatever path spelling was used.
    matchesSet: property(subarray([0, 1, 2]), array(op, { maxLength: 8 }), (legacy, ops) => {
      const { base, repos } = world()
      const model = new Set<string>(legacy.map((i) => repos[i] as string))
      if (legacy.length > 0) {
        mkdirSync(join(base, 'config', 'zharness'), { recursive: true })
        writeFileSync(join(base, 'config', 'zharness', 'repos'), legacy.map((i) => `${repos[i]}\n`).join(''))
      }
      for (const { add, repo, viaLink } of ops) {
        const path = viaLink ? join(base, `l${repo}`) : (repos[repo] as string)
        const error = add ? m.register(path) : m.unregister(path)
        if (error !== undefined) return false
        if (add) model.add(repos[repo] as string)
        else model.delete(repos[repo] as string)
      }
      const got = m.registered()
      return got.length === new Set(got).size && got.length === model.size && got.every((p) => model.has(p))
    }),
    // Not vacuous: registering one repo twice through two spellings lists it once.
    nonVacuous: property(constantFrom(0, 1, 2), (i) => {
      const { base, repos } = world()
      m.register(repos[i] as string)
      m.register(join(base, `l${i}`))
      return m.registered().length === 1
    }),
  }
}
