import { afterAll, describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { routes } from '../../src/routes'
import { removeTempDirs, tempDir, testEnv } from '../helpers'

const root = resolve(import.meta.dir, '..', '..')
const cli = join(root, 'src', 'cli.ts')

afterAll(removeTempDirs)

function run(args: string[]) {
  return spawnSync(process.execPath, [cli, ...args], { cwd: root, encoding: 'utf8', env: testEnv() })
}

describe('cli skeleton', () => {
  test('prints the version', () => {
    const result = run(['--version'])
    expect(result.status).toBe(0)
    expect(result.stdout).toBe('zhrn version 0.0.0-dev\n')
  })

  test('help lists exactly the installer verbs', () => {
    const result = run(['--help'])
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('zhrn install')
    expect(result.stdout).toContain('zhrn update')
    expect(result.stdout).toContain('zhrn uninstall')
    expect(result.stdout).not.toContain('orchestrate')
  })

  test('help names the check, git and pr subcommands', () => {
    const result = run(['--help'])
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('\n  zhrn check risk|panel|proof|worktree [args]\n')
    expect(result.stdout).toContain('\n  zhrn git scan|group\n')
    expect(result.stdout).toContain('\n  zhrn pr state PR [PR...]\n')
    expect(result.stdout).toContain('\n  zhrn runtime detect [--json]\n')
    expect(result.stdout).toContain('see `zhrn check --help`')
  })

  test('uninstall rejects unknown arguments before resolving a repository', () => {
    const result = run(['uninstall', '--bogus'])
    expect(result.status).toBe(2)
    expect(result.stderr).toContain("unknown uninstall argument '--bogus'")
  })

  test('unknown commands fail closed', () => {
    const result = run(['preflight'])
    expect(result.status).toBe(2)
    expect(result.stderr).toContain("unknown command 'preflight'")
  })
})

describe('route metadata', () => {
  test('registers exactly the installer verbs', () => {
    expect(routes.map((route) => route.name)).toEqual(['install', 'update', 'uninstall'])
  })
})

test('package output is deterministic across independent temporary roots', () => {
  const result = spawnSync(process.execPath, [join(root, 'scripts', 'package.ts'), '--check'], {
    cwd: root,
    encoding: 'utf8',
  })
  expect(result.stderr).toBe('')
  expect(result.status).toBe(0)
  expect(result.stdout).toContain('package output deterministic:')
})

describe('release build', () => {
  const release = join(root, 'scripts', 'release.ts')

  function buildArgs(): string[] {
    const result = spawnSync(process.execPath, [release, '--print-build-args'], { cwd: root, encoding: 'utf8', env: testEnv() })
    expect(result.status, result.stderr).toBe(0)
    return result.stdout.trimEnd().split('\n')
  }

  test('does not enable Bun bytecode (ADR 0023 decision 6)', () => {
    const source = readFileSync(release, 'utf8')
    expect(source).toContain("'--compile'")
    const enabled = /['"]--bytecode['"]|bytecode\s*:/.test(source)
    expect(enabled, 'release.ts must not pass --bytecode (ADR 0023 decision 6)').toBe(false)
  })

  test('compiles with --splitting and without consumer config', () => {
    const flags = ['--compile', '--splitting', '--no-compile-autoload-dotenv', '--no-compile-autoload-bunfig']
    expect(buildArgs()).toEqual(expect.arrayContaining(flags))
    expect(buildArgs().some((arg) => arg.startsWith('--bytecode'))).toBe(false)
  })

  test('the latency gate builds with the release flags', () => {
    const bench = join(root, '..', 'scripts', 'ci', 'bench-plan-latency.sh')
    const result = spawnSync('bash', [bench, '--flags-selftest'], { cwd: root, encoding: 'utf8', env: testEnv() })
    expect(result.status, `${result.stdout}${result.stderr}`).toBe(0)
  })

  // The host's own target, so the binary runs here and no other Bun is downloaded.
  test('release flags give identical binaries, and every command starts from one', () => {
    const args = buildArgs()
    args.splice(args.indexOf('--target'), 2)
    const dir = tempDir('zhrn-release-flags-')
    const outfile = args.indexOf('--outfile') + 1
    const [first, second] = ['a', 'b'].map((name) => {
      const binary = join(dir, name, 'zhrn')
      const built = spawnSync(process.execPath, args.map((arg, index) => (index === outfile ? binary : arg)), { cwd: root, encoding: 'utf8', env: testEnv() })
      expect(built.status, built.stderr).toBe(0)
      return binary
    }) as [string, string]
    expect(readFileSync(first).equals(readFileSync(second))).toBe(true)

    const repo = join(dir, 'repo')
    const env = testEnv({ HOME: dir, XDG_CONFIG_HOME: join(dir, 'config') })
    expect(spawnSync('git', ['init', '-q', repo], { env }).status).toBe(0)
    const commit = ['-c', 'user.name=t', '-c', 'user.email=t@localhost', '-c', 'core.hooksPath=/dev/null', 'commit', '-q', '--allow-empty', '-m', 'init']
    expect(spawnSync('git', commit, { cwd: repo, env }).status).toBe(0)
    // One row per command, in order: exit code, and text its own code prints.
    const commands: [args: string[], status: number, output: string][] = [
      [['--version'], 0, 'zhrn version '],
      [['--help'], 0, 'zhrn uninstall'],
      [['install'], 0, 'installed'],
      [['update', '--check'], 0, ''],
      [['update'], 0, 'update complete.'],
      [['plan', '--help'], 0, 'usage: zhrn plan'],
      [['plan', 'new', 'demo', '--lane', 'normal', '--phase', 'main', '--classes', 'unit', '--proof', 'test -d .git'], 0, ''],
      [['plan', 'status'], 0, 'main'],
      [['plan', 'next'], 0, 'main'],
      [['plan', 'log', 'main', 'decision', 'started'], 1, 'no ## Log section'],
      [['plan', 'block', 'main'], 0, ''],
      [['plan', 'baseline', '--list'], 2, 'no gate commands found'],
      [['plan', 'guard', '--staged'], 0, ''],
      [['check', '--help'], 0, 'usage: zhrn check'],
      [['check', 'risk', '--help'], 0, 'Usage: zhrn check risk'],
      [['check', 'panel', '--help'], 0, 'usage: zhrn check panel'],
      [['check', 'proof', '--', 'test -d .git'], 0, 'PASS'],
      [['check', 'formal', '--help'], 0, 'Usage: zhrn check formal'],
      [['check', 'worktree', '--help'], 0, 'Usage: zhrn check worktree'],
      [['git', '--help'], 0, 'zhrn git'],
      [['git', 'scan'], 0, 'ok'],
      [['git', 'group'], 0, ''],
      [['pr', '--help'], 0, 'usage: zhrn pr'],
      [['pr', 'state'], 2, 'usage'],
      [['runtime', 'detect', '--json'], 0, '"matched"'],
      [['uninstall'], 0, 'removed'],
    ]
    for (const [command, status, output] of commands) {
      const result = spawnSync(first, command, { cwd: repo, encoding: 'utf8', env })
      const printed = result.stdout + result.stderr
      expect(result.status, `zhrn ${command.join(' ')}: ${printed}`).toBe(status)
      expect(printed, `zhrn ${command.join(' ')}`).toContain(output)
    }
  }, 60_000)
})
