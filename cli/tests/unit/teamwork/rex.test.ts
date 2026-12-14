import { afterEach, describe, expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { runTeamworkConformance } from '../../../src/teamwork/conformance'
import { RexTeamworkRuntime } from '../../../src/teamwork/rex'

const root = resolve(import.meta.dir, '..', '..', '..')
const FAKE = join(root, 'tests', 'fixtures', 'fake-rex')
const CLI = join(root, 'src', 'cli.ts')
const dirs: string[] = []
const temp = (prefix: string): string => {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(dir)
  return dir
}
const script = (body: string): string => {
  const file = join(temp('zhrn-rex-bin-'), 'cmd')
  writeFileSync(file, `#!/bin/sh\n${body}\n`)
  chmodSync(file, 0o755)
  return file
}
const until = async (check: () => Promise<boolean>): Promise<void> => {
  for (let tries = 0; tries < 200 && !(await check()); tries += 1) await new Promise((wait) => setTimeout(wait, 25))
}
/** A fake rex state dir and the env that points fake-rex at it. */
const fakeRex = (): { env: Record<string, string>; sessions: () => string[] } => {
  const state = temp('zhrn-rex-state-')
  return {
    env: { PATH: process.env.PATH ?? '', FAKE_REX_DIR: state },
    sessions: () => (existsSync(join(state, 'sessions')) ? readdirSync(join(state, 'sessions')) : []),
  }
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('RexTeamworkRuntime', () => {
  test('passes conformance and leaves no rex session behind', async () => {
    const cwd = temp('zhrn-rex-cwd-')
    const rex = fakeRex()
    const result = await runTeamworkConformance(new RexTeamworkRuntime({ rexBin: FAKE, env: rex.env }), { cwd })
    expect(result.evidence.map((entry) => entry.step)).toEqual(['spawn', 'initial inspect', 'steering', 'stopped inspect', 'stopped send rejected', 'recovered by pickup', 'final inspect', 'first post-pickup turn'])
    expect(result.ok).toBe(true)
    await until(async () => rex.sessions().length === 0)
    expect(rex.sessions()).toEqual([])
  })

  test('a stopped or never-spawned session refuses send and names pickup; an unsafe session id is refused', async () => {
    const cwd = temp('zhrn-rex-cwd-')
    const rex = fakeRex()
    const runtime = new RexTeamworkRuntime({ rexBin: FAKE, env: rex.env })
    const agent = await runtime.spawn({ name: 'worker', cwd, prompt: 'start', sessionId: 'fixed-1' })
    expect(agent).toEqual({ runtime: 'rex', name: 'worker', cwd, sessionId: 'fixed-1' })
    await runtime.stop(agent)
    expect((await runtime.inspect(agent)).state).toBe('stopped')
    await expect(runtime.send(agent, 'no restart', 'prompt')).rejects.toThrow('use pickup')
    const stranger = { runtime: 'rex', name: 'x', cwd, sessionId: 'never' }
    expect((await runtime.inspect(stranger)).state).toBe('missing')
    await expect(runtime.send(stranger, 'hi', 'prompt')).rejects.toThrow('use pickup')
    await expect(runtime.spawn({ name: 'bad', cwd, prompt: 'p', sessionId: 'a b' })).rejects.toThrow('session id')
  })

  test('prompts reach the agent verbatim: quotes, $, &, ; and a leading dash are not syntax', async () => {
    const cwd = temp('zhrn-rex-cwd-')
    const rex = fakeRex()
    const first = `-start: it's "$HOME" & echo x; $(id)`
    const steer = `--steer: don't run $(id) ; echo pwned`
    const runtime = new RexTeamworkRuntime({ rexBin: FAKE, env: rex.env })
    const agent = await runtime.spawn({ name: 'worker', cwd, prompt: first, sessionId: 'q-1' })
    await runtime.send(agent, steer, 'steer')
    await until(async () => ((await runtime.inspect(agent)).turns ?? 0) >= 2)
    await runtime.stop(agent)
    expect(readFileSync(join(cwd, '.zhrn-stub', 'q-1.turns'), 'utf8')).toBe(`${first}\n${steer}\n`)
  })

  test('an agent that exits reads missing, its leftover session is killed, and send refuses', async () => {
    const cwd = temp('zhrn-rex-cwd-')
    const rex = fakeRex()
    const runtime = new RexTeamworkRuntime({ rexBin: FAKE, env: rex.env, agentCmd: script('exit 0') })
    const agent = await runtime.spawn({ name: 'worker', cwd, prompt: 'p', sessionId: 'gone-1' })
    await until(async () => (await runtime.inspect(agent)).state !== 'running')
    expect((await runtime.inspect(agent)).state).toBe('missing')
    expect(rex.sessions()).toEqual([])
    await expect(runtime.send(agent, 'hi', 'prompt')).rejects.toThrow('use pickup')
    await runtime.stop(agent)
  })

  test('rex new that prints no block kills the session it made', async () => {
    const cwd = temp('zhrn-rex-cwd-')
    const rex = fakeRex()
    const broken = script(`if [ "$1" = new ]; then '${FAKE}' "$@" >/dev/null; ls "$FAKE_REX_DIR/sessions" | sed 's/^/{"session_id":"session:/; s/$/"}/'; else exec '${FAKE}' "$@"; fi`)
    const runtime = new RexTeamworkRuntime({ rexBin: broken, env: rex.env })
    await expect(runtime.spawn({ name: 'worker', cwd, prompt: 'p', sessionId: 'b-1' })).rejects.toThrow('no block')
    expect(rex.sessions()).toEqual([])
  })

  test('zhrn teamwork conformance --runtime rex runs with --rex-bin', () => {
    const cwd = temp('zhrn-rex-cli-')
    const rex = fakeRex()
    const run = spawnSync('bun', [CLI, 'teamwork', 'conformance', '--runtime', 'rex', '--rex-bin', FAKE, '--cwd', cwd], { encoding: 'utf8', env: { ...process.env, ...rex.env } })
    expect(run.stderr).toBe('')
    expect(run.status).toBe(0)
    expect((JSON.parse(run.stdout) as { ok: boolean; runtime: string }).runtime).toBe('rex')
  })
})
