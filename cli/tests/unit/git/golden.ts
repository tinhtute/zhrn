// Golden replay for the `zstack-cli git` and `zstack-cli pr` families (cli/tests/fixtures/{git,pr}),
// per cli/tests/fixtures/check/MANIFEST.md § Replay contract.
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CLI, CLI_ROOT, replayEnv } from '../check/replay'

export interface Golden {
  name: string
  script: string
  recipe: string | null
  cwd: 'repo' | 'outside'
  path_prepend: string | null
  env: Record<string, string>
  argv: string[]
  stdout: string
  stderr: string
  rc: number
}

export const FIXTURE_ROOT = join(CLI_ROOT, 'tests', 'fixtures')

export function goldens(family: 'git' | 'pr'): Golden[] {
  const dir = join(FIXTURE_ROOT, family)
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as Golden)
}

export function zstackCli(args: string[], cwd: string, env: Record<string, string>) {
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd, env, encoding: 'utf8' })
  return { stdout: r.stdout, stderr: r.stderr, rc: r.status }
}

/** A fresh `<TMP>` with an empty `<TMP>/repo`; removed after `fn`. */
export function withSandbox<T>(fn: (tmp: string, repo: string) => T): T {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'zstack-cli-stage-')))
  const repo = join(tmp, 'repo')
  mkdirSync(repo)
  try {
    return fn(tmp, repo)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

/** Replay one golden through `zstack-cli <subcommand...>`; stdout/stderr come back with the sandbox as `<TMP>`. */
export function replay(family: 'git' | 'pr', c: Golden, subcommand: string[]) {
  return withSandbox((tmp, repo) => {
    const famDir = join(FIXTURE_ROOT, family)
    const extra = Object.fromEntries(Object.entries(c.env).map(([k, v]) => [k, v.replaceAll('<TMP>', tmp)]))
    const env = replayEnv(extra)
    if (c.path_prepend !== null) env.PATH = `${join(famDir, c.path_prepend)}:${env.PATH ?? ''}`
    if (c.recipe !== null) {
      const r = spawnSync('bash', [join(famDir, c.recipe)], { cwd: tmp, env: { ...env, REPO: repo }, encoding: 'utf8' })
      if (r.status !== 0) throw new Error(`recipe ${c.recipe} failed: ${r.stderr}`)
    }
    const got = zstackCli([...subcommand, ...c.argv], c.cwd === 'repo' ? repo : tmp, env)
    return { ...got, stdout: got.stdout.replaceAll(tmp, '<TMP>'), stderr: got.stderr.replaceAll(tmp, '<TMP>') }
  })
}

/** Run git in `repo` with the replay env; throws on failure. */
export function git(repo: string, ...args: string[]): string {
  const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: repo, env: replayEnv(), encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${r.stderr}`)
  return r.stdout
}
