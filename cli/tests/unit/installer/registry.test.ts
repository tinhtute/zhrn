import { afterAll, afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import * as plan from '../../../src/transaction/plan'
import * as registry from '../../../src/installer/registry'
import { removeTempDirs, tempDir, testEnv } from '../../helpers'

afterAll(removeTempDirs)

const REGISTRY_MODULE = join(import.meta.dir, '..', '..', '..', 'src', 'installer', 'registry.ts')
const ID = '11111111-2222-4333-8444-555555555555'
let saved: string | undefined
let config: string

beforeEach(() => {
  saved = process.env.XDG_CONFIG_HOME
  config = tempDir('zstack-cli-registry-config-')
  process.env.XDG_CONFIG_HOME = config
})
afterEach(() => {
  if (saved === undefined) delete process.env.XDG_CONFIG_HOME
  else process.env.XDG_CONFIG_HOME = saved
})

const lockDir = () => registry.registryPath() + '.lock'

async function deadPid(): Promise<number> {
  const child = Bun.spawn([process.execPath, '-e', ''], { stdout: 'ignore', stderr: 'ignore' })
  await child.exited
  return child.pid
}

describe('repo registry', () => {
  test('register and unregister keep a set of canonical roots and leave no lock or temp file', () => {
    const a = tempDir('zstack-cli-registry-a-')
    const b = tempDir('zstack-cli-registry-b-')
    expect(registry.register(a)).toBeUndefined()
    expect(registry.register(b)).toBeUndefined()
    expect(registry.register(a)).toBeUndefined()
    expect(registry.registered()).toEqual([a, b])
    expect(registry.unregister(a)).toBeUndefined()
    expect(registry.registered()).toEqual([b])
    expect(readdirSync(join(config, 'zhrn'))).toEqual(['repos'])
  })

  test('unregister with no registry writes nothing', () => {
    expect(registry.unregister(tempDir('zstack-cli-registry-a-'))).toBeUndefined()
    expect(readdirSync(config)).toEqual([])
  })

  test('concurrent registers from several processes lose no entry (registry-race)', async () => {
    const scriptDir = tempDir('zstack-cli-registry-writer-')
    const script = join(scriptDir, 'writer.ts')
    writeFileSync(script, [
      "import { existsSync, mkdirSync } from 'node:fs'",
      "import { join } from 'node:path'",
      'import { register } from ' + JSON.stringify(REGISTRY_MODULE),
      'const [base, go, count] = process.argv.slice(2) as [string, string, string]',
      'const dirs = Array.from({ length: Number(count) }, (_, index) => join(base, String(index)))',
      'for (const dir of dirs) mkdirSync(dir, { recursive: true })',
      'while (!existsSync(go)) {}',
      'for (const dir of dirs) {',
      '  const warning = register(dir)',
      '  if (warning !== undefined) { console.log(warning); process.exit(1) }',
      '}',
      '',
    ].join('\n'))
    const writers = 6
    const each = 25
    const repos = tempDir('zstack-cli-registry-repos-')
    const go = join(repos, 'go')
    const children = Array.from({ length: writers }, (_, index) =>
      Bun.spawn([process.execPath, script, join(repos, 'w' + index), go, String(each)], { stdout: 'pipe', stderr: 'pipe', env: testEnv({ XDG_CONFIG_HOME: config }) }))
    await Bun.sleep(400)
    writeFileSync(go, '')
    const codes = await Promise.all(children.map((child) => child.exited))
    const output = (await Promise.all(children.map((child) => new Response(child.stdout).text()))).join('')
    expect(output).toBe('')
    expect(codes).toEqual(Array.from({ length: writers }, () => 0))
    const rows = registry.registered()
    expect(new Set(rows).size).toBe(rows.length)
    expect(rows.length).toBe(writers * each)
    expect(readdirSync(join(config, 'zhrn'))).toEqual(['repos'])
  }, 60000)

  test('a registry lock left by a dead process is taken over', async () => {
    const a = tempDir('zstack-cli-registry-a-')
    mkdirSync(lockDir(), { recursive: true })
    writeFileSync(join(lockDir(), plan.lockOwnerName(ID, await deadPid())), '')
    expect(registry.register(a)).toBeUndefined()
    expect(registry.registered()).toEqual([a])
    expect(existsSync(lockDir())).toBe(false)
  })

  test('a registry lock held by a live process is waited for, then reported, and nothing is written', () => {
    const a = tempDir('zstack-cli-registry-a-')
    const b = tempDir('zstack-cli-registry-b-')
    expect(registry.register(a)).toBeUndefined()
    const before = readFileSync(registry.registryPath(), 'utf8')
    mkdirSync(lockDir())
    const entry = plan.lockOwnerName(ID, process.ppid)
    writeFileSync(join(lockDir(), entry), '')
    const started = Date.now()
    expect(registry.register(b, 150)).toMatch(/lock is already held/)
    expect(registry.unregister(a, 150)).toMatch(/lock is already held/)
    expect(Date.now() - started).toBeGreaterThanOrEqual(300)
    expect(readFileSync(registry.registryPath(), 'utf8')).toBe(before)
    expect(readdirSync(lockDir())).toEqual([entry])
  })
})
