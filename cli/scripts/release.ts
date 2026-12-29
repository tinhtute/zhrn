import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'

const root = resolve(import.meta.dir, '..')
const entry = join(root, 'src', 'cli.ts')
const outputRoot = join(root, 'dist-release')

const targets = {
  darwin_arm64: 'bun-darwin-arm64',
  linux_amd64: 'bun-linux-x64-baseline',
  linux_arm64: 'bun-linux-arm64',
} as const

type Asset = keyof typeof targets

function run(command: string, args: string[], cwd = root, env: NodeJS.ProcessEnv = process.env) {
  return spawnSync(command, args, { cwd, encoding: 'utf8', env })
}

function requireOk(result: ReturnType<typeof run>, label: string): void {
  if (result.status !== 0) {
    throw new Error(`${label} failed\n${result.stdout}${result.stderr}`)
  }
}

function optionValue(name: string): string | undefined {
  const index = process.argv.indexOf(name)
  return index >= 0 ? process.argv[index + 1] : undefined
}

const version = optionValue('--version') ?? process.env.ZHRN_VERSION ?? '0.0.0-dev'
const smoke = process.argv.includes('--smoke')
const only = optionValue('--target') as Asset | undefined
if (only !== undefined && !(only in targets)) {
  throw new Error(`unknown target '${only}'; expected one of ${Object.keys(targets).join(', ')}`)
}

// The one list of release build flags: scripts/ci/bench-plan-latency.sh reads it through
// --print-build-args, so the latency gate times the kind of binary a release ships.
function buildArgs(asset: Asset, outfile: string): string[] {
  return [
    'build',
    entry,
    '--compile',
    // Each command loads only its own code (R3 of plan released-latency).
    '--splitting',
    '--target',
    targets[asset],
    '--outfile',
    outfile,
    '--no-compile-autoload-dotenv',
    '--no-compile-autoload-bunfig',
    '--define',
    `process.env.ZHRN_VERSION=${JSON.stringify(version)}`,
  ]
}

function build(asset: Asset): string {
  const binaryDir = join(outputRoot, asset)
  mkdirSync(binaryDir, { recursive: true })
  const outfile = join(binaryDir, 'zstack-cli')
  rmSync(outfile, { force: true })
  requireOk(run(process.execPath, buildArgs(asset, outfile)), `build ${asset}`)

  const archive = join(outputRoot, `zstack-cli_${asset}.tar.gz`)
  rmSync(archive, { force: true })
  requireOk(run('tar', ['-czf', archive, '-C', binaryDir, 'zstack-cli', '-C', root, 'NOTICE.md']), `package ${asset}`)
  checkArchive(archive)
  return archive
}

/** The binary bundles MIT code, so its notice travels with it. The installer unpacks only `zstack-cli`. */
function checkArchive(archive: string): void {
  const names = run('tar', ['-tzf', archive])
  requireOk(names, `list ${archive}`)
  if (names.stdout !== 'zstack-cli\nNOTICE.md\n') throw new Error(`${archive} must hold zstack-cli and NOTICE.md, not ${JSON.stringify(names.stdout)}`)
  const notice = run('tar', ['-xzOf', archive, 'NOTICE.md'])
  requireOk(notice, `read NOTICE.md in ${archive}`)
  if (notice.stdout !== readFileSync(join(root, 'NOTICE.md'), 'utf8')) throw new Error(`NOTICE.md in ${archive} differs from cli/NOTICE.md`)
}

function smokeLinux(binary: string): void {
  if (process.platform !== 'linux' || process.arch !== 'x64') {
    console.log('smoke skipped: linux_amd64 binary smoke requires linux/x64')
    return
  }

  const versionResult = run(binary, ['--version'])
  requireOk(versionResult, 'binary --version')
  if (versionResult.stdout !== `zstack-cli version ${version}\n`) {
    throw new Error(`unexpected binary version: ${JSON.stringify(versionResult.stdout)}`)
  }

  const fileResult = run('file', [binary])
  requireOk(fileResult, 'file(1)')
  if (!fileResult.stdout.includes('ELF 64-bit LSB executable')) {
    throw new Error(`unexpected linux binary format: ${fileResult.stdout}`)
  }

  const repo = mkdtempSync(join(tmpdir(), 'zstack-cli-ts-release-smoke-'))
  const config = mkdtempSync(join(tmpdir(), 'zstack-cli-ts-release-config-'))
  try {
    writeFileSync(join(repo, '.env'), `ZHRN_VERSION=poisoned\nXDG_CONFIG_HOME=/poisoned\n`)
    writeFileSync(join(repo, 'bunfig.toml'), 'this is not valid toml ===\n')
    const env = { PATH: '/definitely/not/in/path', XDG_CONFIG_HOME: config, HOME: config }
    for (const args of [
      ['install', '--root', repo],
      ['update', '--root', repo],
      ['update', '--root', repo, '--check'],
      ['uninstall', '--root', repo],
    ]) {
      const result = run(binary, args, repo, env)
      requireOk(result, `binary ${args.join(' ')}`)
    }
    if (existsSync(join(repo, '.monows', 'WORKFLOW.md'))) {
      throw new Error('smoke uninstall left WORKFLOW.md behind')
    }
  } finally {
    rmSync(repo, { recursive: true, force: true })
    rmSync(config, { recursive: true, force: true })
  }
}

if (process.argv.includes('--print-build-args')) {
  // One argument per line, without building or touching dist-release.
  const asset = only ?? 'darwin_arm64'
  console.log(buildArgs(asset, join(outputRoot, asset, 'zstack-cli')).join('\n'))
  process.exit(0)
}

rmSync(outputRoot, { recursive: true, force: true })
mkdirSync(outputRoot, { recursive: true })
const selected = (only === undefined ? Object.keys(targets) : [only]) as Asset[]
for (const asset of selected) {
  const archive = build(asset)
  const binary = join(outputRoot, asset, 'zstack-cli')
  const size = statSync(archive).size
  console.log(`${asset}: ${archive} (${size} bytes)`)
  if (smoke && asset === 'linux_amd64') smokeLinux(binary)
}
if (smoke) console.log('release smoke passed')
