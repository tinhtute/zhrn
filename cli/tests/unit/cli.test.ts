import { afterAll, describe, expect, test } from 'bun:test'
import { cpSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join, resolve } from 'node:path'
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
    expect(result.stdout).toBe('zstack-cli version 0.0.0-dev\n')
  })

  test('help lists every command', () => {
    const result = run(['--help'])
    expect(result.status).toBe(0)
    const listed = [...(result.stdout.split('SUBCOMMANDS\n')[1] as string).matchAll(/^ {2}(\S+)/gm)].map((m) => m[1])
    expect(listed).toEqual(['install', 'update', 'uninstall', 'plan', 'check', 'git', 'pr', 'runtime'])
  })

  test('uninstall rejects unknown arguments before resolving a repository', () => {
    const result = run(['uninstall', '--bogus'])
    expect(result.status).toBe(2)
    expect(result.stderr).toContain('Unrecognized flag: --bogus in command zstack-cli uninstall')
  })

  test('unknown commands fail closed', () => {
    const result = run(['preflight'])
    expect(result.status).toBe(2)
    expect(result.stderr).toContain('Unknown subcommand "preflight"')
  })

  test('no command is a usage error: the help on stderr', () => {
    const result = run([])
    expect([result.status, result.stdout]).toEqual([2, ''])
    expect(result.stderr).toContain('SUBCOMMANDS')
  })

  test('update refuses --force with --check, and --all without it', () => {
    for (const [args, why] of [[['--force', '--check'], '--force cannot be combined with --check'], [['--all'], '--all requires --check']] as const) {
      const result = run(['update', ...args])
      expect([result.status, result.stdout, result.stderr]).toEqual([2, '', `error: ${why}\nusage: zstack-cli update [flags]\nsee \`zstack-cli update --help\`\n`])
    }
  })

  test('help or version beside real arguments never exits 0: nothing ran', () => {
    for (const args of [['check', 'proof', 'false'], ['check', 'risk', 'HEAD', 'HEAD'], ['pr', 'may-merge', '7', '--plan', 'foo'], ['update', '--check']])
      for (const flag of ['-v', '--version', '-h', '--help']) expect([args, flag, run([...args, flag]).status]).toEqual([args, flag, 2])
    for (const args of [['git', 'scan', '-v'], ['-v', 'git', 'scan'], ['git', 'scan', '--no-help'], ['git', 'scan', '--help=false']]) expect(run(args).status).toBe(2)
    for (const args of [['-v'], ['check', 'proof', '-h'], ['git', 'scan', '--help']]) expect(run(args).status).toBe(0)
  }, 60_000)

  test('a command that ends before its result exits 3', () => {
    const copy = join(tempDir('zstack-cli-early-'), 'src')
    cpSync(join(root, 'src'), copy, { recursive: true })
    symlinkSync(join(root, 'node_modules'), join(copy, '..', 'node_modules'))
    writeFileSync(join(copy, 'git', 'scan.ts'), 'export const runScan = () => new Promise<number>(() => {})\n')
    expect(spawnSync(process.execPath, [join(copy, 'cli.ts'), 'git', 'scan'], { cwd: root, env: testEnv() }).status).toBe(3)
  }, 20_000)

  test('a switch never takes the next argument: `--fix 1` leaves 1 as the pull request', () => {
    const result = run(['pr', 'may-merge', '--fix', '1', '--plan', 'NOT-A-SLUG'])
    expect([result.status, result.stderr.split('\n')[0]]).toEqual([2, 'error: Invalid value for flag --plan: "NOT-A-SLUG". Expected: a plan slug'])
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
    const dir = tempDir('zstack-cli-release-flags-')
    const outfile = args.indexOf('--outfile') + 1
    const [first, second] = ['a', 'b'].map((name) => {
      const binary = join(dir, name, 'zstack-cli')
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
      [['--version'], 0, 'zstack-cli version '],
      [['--help'], 0, 'uninstall'],
      [['install'], 0, 'installed'],
      [['update', '--check'], 0, ''],
      [['update'], 0, 'update complete.'],
      [['plan', '--help'], 0, 'usage: zstack-cli plan'],
      [['plan', 'new', 'demo', '--lane', 'normal', '--phase', 'main', '--classes', 'unit', '--proof', 'test -d .git'], 0, ''],
      [['plan', 'status'], 0, 'main'],
      [['plan', 'next'], 0, 'main'],
      [['plan', 'log', 'main', 'decision', 'started'], 1, 'no ## Log section'],
      [['plan', 'block', 'main'], 0, ''],
      [['plan', 'baseline', '--list'], 2, 'no gate commands found'],
      [['plan', 'guard', '--staged'], 0, ''],
      [['check', '--help'], 0, 'zstack-cli check <subcommand>'],
      [['check', 'risk', '--help'], 0, 'zstack-cli check risk [flags]'],
      [['check', 'panel', '--help'], 0, 'zstack-cli check panel [flags]'],
      [['check', 'proof', '--', 'test -d .git'], 0, 'PASS'],
      [['check', 'formal', '--help'], 0, 'Usage: zstack-cli check formal'],
      [['check', 'worktree', '--help'], 0, 'zstack-cli check worktree [flags]'],
      [['git', '--help'], 0, 'zstack-cli git <subcommand>'],
      [['git', 'scan'], 0, 'ok'],
      [['git', 'group'], 0, ''],
      [['pr', '--help'], 0, 'zstack-cli pr <subcommand>'],
      [['pr', 'state'], 2, 'usage'],
      [['runtime', 'detect', '--json'], 0, '"matched"'],
      [['uninstall'], 0, 'removed'],
    ]
    for (const [command, status, output] of commands) {
      const result = spawnSync(first, command, { cwd: repo, encoding: 'utf8', env })
      const printed = result.stdout + result.stderr
      expect(result.status, `zstack-cli ${command.join(' ')}: ${printed}`).toBe(status)
      expect(printed, `zstack-cli ${command.join(' ')}`).toContain(output)
    }
  }, 60_000)
})
