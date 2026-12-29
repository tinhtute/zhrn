// `zstack-cli install|update|uninstall`: each resolves the exit code, 1 with one `error:` line when it fails.

import { spawnSync } from 'node:child_process'
import { ERR_DRIFT, runCheck } from './check'
import { installProject } from './install'
import { uninstallProject } from './uninstall'
import { UpdateError, updateProject } from './update'

function gitTopLevel(): string {
  const result = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' })
  if (result.status !== 0) throw new Error('not inside a git repository; pass --root <dir>')
  return result.stdout.trim()
}

async function attempt(run: () => string): Promise<number> {
  try {
    process.stdout.write(run())
    return 0
  } catch (error) {
    if (error instanceof UpdateError) process.stdout.write(error.output)
    process.stderr.write(`error: ${error instanceof Error ? error.message : String(error)}\n`)
    return 1
  }
}

export const install = (root: string | undefined, version: string): Promise<number> => attempt(() => installProject(root ?? gitTopLevel(), version).output)
export const uninstall = (root: string | undefined, version: string): Promise<number> => attempt(() => uninstallProject(root ?? gitTopLevel(), version).output)

export const update = (a: { root: string | undefined; check: boolean; all: boolean; force: boolean }, version: string): Promise<number> =>
  attempt(() => {
    const target = a.root ?? (a.all ? process.cwd() : gitTopLevel())
    if (!a.check) return updateProject(target, version, a.force).output
    const { output, failed, drifted } = runCheck(target, a.all)
    process.stdout.write(output)
    if (failed > 0) throw new Error(`${failed} repository(ies) could not be checked`)
    if (drifted > 0) throw new Error(ERR_DRIFT)
    return ''
  })
