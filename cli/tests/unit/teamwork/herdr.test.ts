import { afterEach, describe, expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { runTeamworkConformance } from '../../../src/teamwork/conformance'
import { HerdrTeamworkRuntime, withPrivateHerdrServer } from '../../../src/teamwork/herdr'
import { MAX_TYPED_BYTES, STUB_AGENT, typedLine } from '../../../src/teamwork/stub'

const root = resolve(import.meta.dir, '..', '..', '..')
const FAKE = join(root, 'tests', 'fixtures', 'fake-herdr')
const CLI = join(root, 'src', 'cli.ts')
const dirs: string[] = []
const temp = (prefix: string): string => {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(dir)
  return dir
}
const script = (body: string): string => {
  const file = join(temp('zhrn-herdr-bin-'), 'cmd')
  writeFileSync(file, `#!/bin/sh\n${body}\n`)
  chmodSync(file, 0o755)
  return file
}
const until = async (check: () => Promise<boolean>): Promise<void> => {
  for (let tries = 0; tries < 200 && !(await check()); tries += 1) await new Promise((wait) => setTimeout(wait, 25))
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('HerdrTeamworkRuntime', () => {
  test('passes conformance on a private server, which it stops and removes, and leaves no pane', async () => {
    const cwd = temp('zhrn-herdr-cwd-')
    let serverDir = ''
    const result = await withPrivateHerdrServer({ herdrBin: FAKE, baseEnv: { PATH: process.env.PATH ?? '', HERDR_SOCKET_PATH: '/owner/socket', HERDR_PANE_ID: 'w9:p9' } }, async (env) => {
      serverDir = env.XDG_CONFIG_HOME as string
      expect(serverDir.length).toBeLessThan(40)
      const runtime = new HerdrTeamworkRuntime({ herdrBin: FAKE, env })
      const conformance = await runTeamworkConformance(runtime, { cwd })
      expect(readdirSync(join(serverDir, 'fake-herdr', 'panes'))).toEqual([])
      expect(existsSync(join(serverDir, 'fake-herdr', 'leaked-socket'))).toBe(false)
      return conformance
    })
    expect(result.evidence.map((entry) => entry.step)).toEqual(['spawn', 'initial inspect', 'steering', 'stopped inspect', 'stopped send rejected', 'recovered by pickup', 'final inspect', 'first post-pickup turn'])
    expect(result.ok).toBe(true)
    expect(existsSync(serverDir)).toBe(false)
  })

  test('a stopped or never-spawned session refuses send and names pickup; an unsafe session id is refused', async () => {
    const cwd = temp('zhrn-herdr-cwd-')
    await withPrivateHerdrServer({ herdrBin: FAKE, baseEnv: { PATH: process.env.PATH ?? '' } }, async (env) => {
      const runtime = new HerdrTeamworkRuntime({ herdrBin: FAKE, env })
      const agent = await runtime.spawn({ name: 'worker', cwd, prompt: 'start: a prompt with spaces & $symbols', sessionId: 'fixed-1' })
      expect(agent).toEqual({ runtime: 'herdr', name: 'worker', cwd, sessionId: 'fixed-1' })
      await runtime.stop(agent)
      expect((await runtime.inspect(agent)).state).toBe('stopped')
      await expect(runtime.send(agent, 'no restart', 'prompt')).rejects.toThrow('use pickup')
      const stranger = { runtime: 'herdr', name: 'x', cwd, sessionId: 'never' }
      expect((await runtime.inspect(stranger)).state).toBe('missing')
      await expect(runtime.send(stranger, 'hi', 'prompt')).rejects.toThrow('use pickup')
      await expect(runtime.spawn({ name: 'bad', cwd, prompt: 'p', sessionId: 'a b' })).rejects.toThrow('session id')
    })
  })

  test('prompts reach the agent verbatim: quotes, $, & and ; are not shell syntax', async () => {
    const cwd = temp('zhrn-herdr-cwd-')
    const first = `start: it's "$HOME" & echo x; $(id)`
    const steer = `steer: don't run $(id) ; echo pwned`
    await withPrivateHerdrServer({ herdrBin: FAKE, baseEnv: { PATH: process.env.PATH ?? '' } }, async (env) => {
      const runtime = new HerdrTeamworkRuntime({ herdrBin: FAKE, env })
      const agent = await runtime.spawn({ name: 'worker', cwd, prompt: first, sessionId: 'q-1' })
      await runtime.send(agent, steer, 'steer')
      await until(async () => ((await runtime.inspect(agent)).turns ?? 0) >= 2)
      await runtime.stop(agent)
    })
    expect(readFileSync(join(cwd, '.zhrn-stub', 'q-1.turns'), 'utf8')).toBe(`${first}\n${steer}\n`)
  })

  test('spawn and send type one line: newlines, CR and control characters such as ^C and ^U arrive as spaces', async () => {
    const cwd = temp('zhrn-herdr-cwd-')
    await withPrivateHerdrServer({ herdrBin: FAKE, baseEnv: { PATH: process.env.PATH ?? '' } }, async (env) => {
      const runtime = new HerdrTeamworkRuntime({ herdrBin: FAKE, env })
      const agent = await runtime.spawn({ name: 'worker', cwd, prompt: 'start\u0003a\u0015b\nc\rd\u007fe', sessionId: 'ctl-1' })
      await runtime.send(agent, 'bare\rcr\u0003x\r\ny\u001bz', 'steer')
      await until(async () => ((await runtime.inspect(agent)).turns ?? 0) >= 2)
      await runtime.stop(agent)
    })
    expect(readFileSync(join(cwd, '.zhrn-stub', 'ctl-1.turns'), 'utf8')).toBe('start a b c d e\nbare cr x y z\n')
  })

  test('the pane shell is a plain sh with no history file or rc, and the agent gets the owner SHELL back', async () => {
    const cwd = temp('zhrn-herdr-cwd-')
    const agent = script(`printf '%s' "$SHELL" > agent-shell; exec '${STUB_AGENT}' "$@"`)
    await withPrivateHerdrServer({ herdrBin: FAKE, baseEnv: { PATH: process.env.PATH ?? '', SHELL: '/bin/owner-zsh', HISTFILE: '/owner/history', ENV: '/owner/envrc' } }, async (env) => {
      const runtime = new HerdrTeamworkRuntime({ herdrBin: FAKE, env, agentCmd: agent })
      const handle = await runtime.spawn({ name: 'worker', cwd, prompt: 'p', sessionId: 'sh-1' })
      await until(async () => existsSync(join(cwd, 'agent-shell')))
      expect(readFileSync(join(env.XDG_CONFIG_HOME as string, 'fake-herdr', 'pane-env'), 'utf8')).toBe('SHELL=/bin/sh HISTFILE=/dev/null ENV=unset\n')
      await runtime.stop(handle)
    })
    expect(readFileSync(join(cwd, 'agent-shell'), 'utf8')).toBe(process.env.SHELL ?? '/bin/sh')
  })

  test('a send or spawn line longer than a terminal line is refused before any pane opens, not cut; one at the limit arrives whole', async () => {
    const cwd = temp('zhrn-herdr-cwd-')
    const whole = 'ế'.repeat(Math.floor(MAX_TYPED_BYTES / 3))
    await withPrivateHerdrServer({ herdrBin: FAKE, baseEnv: { PATH: process.env.PATH ?? '' } }, async (env) => {
      const runtime = new HerdrTeamworkRuntime({ herdrBin: FAKE, env })
      await expect(runtime.spawn({ name: 'worker', cwd, prompt: 'x'.repeat(MAX_TYPED_BYTES), sessionId: 'long-0' })).rejects.toThrow(`at most ${MAX_TYPED_BYTES}`)
      expect(readdirSync(join(env.XDG_CONFIG_HOME as string, 'fake-herdr', 'panes'))).toEqual([])
      const agent = await runtime.spawn({ name: 'worker', cwd, prompt: 'start', sessionId: 'long-1' })
      await expect(runtime.send(agent, `${whole}ế`, 'steer')).rejects.toThrow(`at most ${MAX_TYPED_BYTES}`)
      await runtime.send(agent, whole, 'steer')
      await until(async () => ((await runtime.inspect(agent)).turns ?? 0) >= 2)
      await runtime.stop(agent)
    })
    expect(readFileSync(join(cwd, '.zhrn-stub', 'long-1.turns'), 'utf8')).toBe(`start\n${whole}\n`)
    expect(typedLine('x'.repeat(MAX_TYPED_BYTES), 'line')).toHaveLength(MAX_TYPED_BYTES)
    expect(() => typedLine('x'.repeat(MAX_TYPED_BYTES + 1), 'line')).toThrow(`line is ${MAX_TYPED_BYTES + 1} bytes`)
  })

  test('an agent that exits leaves no shell: inspect says missing and send refuses instead of typing', async () => {
    const cwd = temp('zhrn-herdr-cwd-')
    await withPrivateHerdrServer({ herdrBin: FAKE, baseEnv: { PATH: process.env.PATH ?? '' } }, async (env) => {
      const runtime = new HerdrTeamworkRuntime({ herdrBin: FAKE, env, agentCmd: script('exit 0') })
      const agent = await runtime.spawn({ name: 'worker', cwd, prompt: 'p', sessionId: 'gone-1' })
      await until(async () => (await runtime.inspect(agent)).state !== 'running')
      expect((await runtime.inspect(agent)).state).toBe('missing')
      await expect(runtime.send(agent, 'touch typed-into-shell', 'prompt')).rejects.toThrow('use pickup')
      await runtime.stop(agent)
    })
    expect(existsSync(join(cwd, 'typed-into-shell'))).toBe(false)
  })

  test('a failed agent start closes its workspace and does not hold the session', async () => {
    const cwd = temp('zhrn-herdr-cwd-')
    const flaky = script(`[ "$1 $2" = "pane run" ] && [ ! -f "$XDG_CONFIG_HOME/ok" ] && { touch "$XDG_CONFIG_HOME/ok"; echo boom >&2; exit 1; }\nexec '${FAKE}' "$@"`)
    await withPrivateHerdrServer({ herdrBin: FAKE, baseEnv: { PATH: process.env.PATH ?? '' } }, async (env) => {
      const runtime = new HerdrTeamworkRuntime({ herdrBin: flaky, env })
      await expect(runtime.spawn({ name: 'worker', cwd, prompt: 'p', sessionId: 'f-1' })).rejects.toThrow('boom')
      expect(readdirSync(join(env.XDG_CONFIG_HOME as string, 'fake-herdr', 'panes'))).toEqual([])
      const agent = await runtime.spawn({ name: 'worker', cwd, prompt: 'p', sessionId: 'f-1' })
      expect((await runtime.inspect(agent)).state).toBe('running')
      await runtime.stop(agent)
    })
  })

  test('SIGTERM during a run still stops the private server and removes its directory', async () => {
    const cwd = temp('zhrn-herdr-cwd-')
    const child = script(`exec bun -e "
      const { HerdrTeamworkRuntime, withPrivateHerdrServer } = await import('${join(root, 'src', 'teamwork', 'herdr.ts')}')
      await withPrivateHerdrServer({ herdrBin: '${FAKE}', baseEnv: { PATH: process.env.PATH } }, async (env) => {
        await new HerdrTeamworkRuntime({ herdrBin: '${FAKE}', env }).spawn({ name: 'w', cwd: '${cwd}', prompt: 'p', sessionId: 's-1' })
        console.log(env.XDG_CONFIG_HOME)
        await new Promise(() => {})
      })"`)
    const run = Bun.spawn([child], { stdout: 'pipe', stderr: 'pipe' })
    const reader = run.stdout.getReader()
    const serverDir = new TextDecoder().decode((await reader.read()).value).trim()
    expect(existsSync(serverDir)).toBe(true)
    run.kill('SIGTERM')
    expect(await run.exited).toBe(143)
    expect(existsSync(serverDir)).toBe(false)
  })

  test('zhrn teamwork conformance --runtime herdr runs on a private server', () => {
    const cwd = temp('zhrn-herdr-cli-')
    const run = spawnSync('bun', [CLI, 'teamwork', 'conformance', '--runtime', 'herdr', '--herdr-bin', FAKE, '--cwd', cwd], { encoding: 'utf8' })
    expect(run.stderr).toBe('')
    expect(run.status).toBe(0)
    expect((JSON.parse(run.stdout) as { ok: boolean; runtime: string }).runtime).toBe('herdr')
  })
})
