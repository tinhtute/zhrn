import { afterEach, describe, expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { runTeamworkConformance } from '../../../src/teamwork/conformance'
import { RexTeamworkRuntime } from '../../../src/teamwork/rex'
import { MAX_TYPED_BYTES } from '../../../src/teamwork/stub'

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
const fakeRex = (): { env: Record<string, string>; state: string; sessions: () => string[] } => {
  const state = temp('zhrn-rex-state-')
  return {
    env: { PATH: process.env.PATH ?? '', FAKE_REX_DIR: state },
    state,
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
    expect(readFileSync(join(rex.state, 'sessions', rex.sessions()[0] as string, 'shell'), 'utf8')).toBe('none')
    await runtime.stop(agent)
    expect(readFileSync(join(cwd, '.zhrn-stub', 'q-1.turns'), 'utf8')).toBe(`${first}\n${steer}\n`)
  })

  test('send types one line: newlines, carriage returns and control characters become spaces', async () => {
    const cwd = temp('zhrn-rex-cwd-')
    const rex = fakeRex()
    const runtime = new RexTeamworkRuntime({ rexBin: FAKE, env: rex.env })
    const agent = await runtime.spawn({ name: 'worker', cwd, prompt: 'start', sessionId: 'line-1' })
    await runtime.send(agent, 'a\nb\rc\u0003d\r\ne\u0004f', 'steer')
    await until(async () => ((await runtime.inspect(agent)).turns ?? 0) >= 2)
    await runtime.stop(agent)
    expect(readFileSync(join(cwd, '.zhrn-stub', 'line-1.turns'), 'utf8')).toBe('start\na b c d e f\n')
  })

  test('the spawn prompt is one turn too: newlines and control characters become spaces', async () => {
    const cwd = temp('zhrn-rex-cwd-')
    const rex = fakeRex()
    const runtime = new RexTeamworkRuntime({ rexBin: FAKE, env: rex.env })
    const agent = await runtime.spawn({ name: 'worker', cwd, prompt: 'a\nb\rc\u0003d', sessionId: 'sp-1' })
    await until(async () => ((await runtime.inspect(agent)).turns ?? 0) >= 1)
    await runtime.stop(agent)
    expect(readFileSync(join(cwd, '.zhrn-stub', 'sp-1.turns'), 'utf8')).toBe('a b c d\n')
  })

  test('a send longer than a terminal line is refused, not cut; one at the limit arrives whole', async () => {
    const cwd = temp('zhrn-rex-cwd-')
    const rex = fakeRex()
    const whole = 'ế'.repeat(Math.floor(MAX_TYPED_BYTES / 3))
    const runtime = new RexTeamworkRuntime({ rexBin: FAKE, env: rex.env })
    const agent = await runtime.spawn({ name: 'worker', cwd, prompt: 'start', sessionId: 'long-1' })
    await expect(runtime.send(agent, `${whole}ế`, 'steer')).rejects.toThrow(`at most ${MAX_TYPED_BYTES}`)
    await runtime.send(agent, whole, 'steer')
    await until(async () => ((await runtime.inspect(agent)).turns ?? 0) >= 2)
    await runtime.stop(agent)
    expect(readFileSync(join(cwd, '.zhrn-stub', 'long-1.turns'), 'utf8')).toBe(`start\n${whole}\n`)
  })

  test('send to an agent that exited, with no inspect first, refuses with pickup and kills the leftover session', async () => {
    const cwd = temp('zhrn-rex-cwd-')
    const rex = fakeRex()
    const runtime = new RexTeamworkRuntime({ rexBin: FAKE, env: rex.env, agentCmd: script('exit 0') })
    const agent = await runtime.spawn({ name: 'worker', cwd, prompt: 'p', sessionId: 'gone-2' })
    const block = join(rex.state, 'sessions', rex.sessions()[0] as string, 'block')
    await until(async () => !existsSync(block))
    expect(rex.sessions()).toHaveLength(1)
    await expect(runtime.send(agent, 'hi', 'prompt')).rejects.toThrow('has exited; use pickup')
    expect(rex.sessions()).toEqual([])
  })

  test('a leftover session rex kill cannot remove is reported, not forgotten', async () => {
    const cwd = temp('zhrn-rex-cwd-')
    const rex = fakeRex()
    const stuck = script(`if [ "$1" = kill ]; then echo 'Error: kill refused' >&2; exit 1; fi; exec '${FAKE}' "$@"`)
    const runtime = new RexTeamworkRuntime({ rexBin: stuck, env: rex.env, agentCmd: script('exit 0') })
    const agent = await runtime.spawn({ name: 'worker', cwd, prompt: 'p', sessionId: 'stuck-1' })
    const block = join(rex.state, 'sessions', rex.sessions()[0] as string, 'block')
    await until(async () => !existsSync(block))
    await expect(runtime.inspect(agent)).rejects.toThrow('left behind')
    await expect(runtime.send(agent, 'hi', 'prompt')).rejects.toThrow('left behind')
    expect(rex.sessions()).toHaveLength(1)
  })

  test('two spawns of one session id at once start one rex session', async () => {
    const cwd = temp('zhrn-rex-cwd-')
    const rex = fakeRex()
    const runtime = new RexTeamworkRuntime({ rexBin: FAKE, env: rex.env })
    const spec = { name: 'worker', cwd, prompt: 'p', sessionId: 'dup-1' }
    const results = await Promise.allSettled([runtime.spawn(spec), runtime.spawn(spec)])
    expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected'])
    expect(rex.sessions()).toHaveLength(1)
    await runtime.stop({ runtime: 'rex', name: 'worker', cwd, sessionId: 'dup-1' })
    expect(rex.sessions()).toEqual([])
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

  test('rex new that prints no JSON, or times out, has its session killed by label', async () => {
    const cwd = temp('zhrn-rex-cwd-')
    const rex = fakeRex()
    const garbled = script(`if [ "$1" = new ]; then '${FAKE}' "$@" >/dev/null; echo 'not json'; else exec '${FAKE}' "$@"; fi`)
    await expect(new RexTeamworkRuntime({ rexBin: garbled, env: rex.env }).spawn({ name: 'worker', cwd, prompt: 'p', sessionId: 'g-1' })).rejects.toThrow('no block')
    expect(rex.sessions()).toEqual([])
    const slow = script(`if [ "$1" = new ]; then '${FAKE}' "$@" >/dev/null; exec sleep 5; else exec '${FAKE}' "$@"; fi`)
    await expect(new RexTeamworkRuntime({ rexBin: slow, env: rex.env, commandTimeoutMs: 500 }).spawn({ name: 'worker', cwd, prompt: 'p', sessionId: 't-1' })).rejects.toThrow('rex new')
    expect(rex.sessions()).toEqual([])
  })

  test('SIGINT during zhrn teamwork conformance --runtime rex kills its live session and exits 130', async () => {
    const cwd = temp('zhrn-rex-cli-')
    const rex = fakeRex()
    // The agent never persists a turn, so conformance polls `rex block inspect`; that call means rex new returned.
    const logged = script(`echo "$1" >> '${rex.state}/calls'; exec '${FAKE}' "$@"`)
    const run = Bun.spawn(['bun', CLI, 'teamwork', 'conformance', '--runtime', 'rex', '--rex-bin', logged, '--agent-cmd', script('exec sleep 30'), '--cwd', cwd], { env: { ...process.env, ...rex.env }, stdout: 'pipe', stderr: 'pipe' })
    const calls = join(rex.state, 'calls')
    await until(async () => existsSync(calls) && readFileSync(calls, 'utf8').includes('block'))
    expect(rex.sessions().length).toBe(1)
    run.kill('SIGINT')
    expect(await run.exited).toBe(130)
    expect(rex.sessions()).toEqual([])
  })

  test('SIGTERM while rex new is in flight kills the session it made, found by its label, and exits 143', async () => {
    const cwd = temp('zhrn-rex-cli-')
    const rex = fakeRex()
    // The wrapper hangs after rex new made the session; it is orphaned when zhrn exits, so its sleep is short.
    const slow = script(`if [ "$1" = new ]; then '${FAKE}' "$@" >/dev/null; exec sleep 3; else exec '${FAKE}' "$@"; fi`)
    const run = Bun.spawn(['bun', CLI, 'teamwork', 'conformance', '--runtime', 'rex', '--rex-bin', slow, '--cwd', cwd], { env: { ...process.env, ...rex.env }, stdout: 'pipe', stderr: 'pipe' })
    // fake-rex marks the block once the agent's pids are recorded, so its kill can stop the agent.
    await until(async () => rex.sessions().some((session) => existsSync(join(rex.state, 'sessions', session, 'block'))))
    expect(rex.sessions().length).toBe(1)
    run.kill('SIGTERM')
    expect(await run.exited).toBe(143)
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
