import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runChild } from '../../../src/check/child'
import { CLI_ROOT, replayEnv } from './replay'

// The shared runner (src/check/child.ts) against the two runners it replaced. Those are
// read from git at BASE, never copied here. Each case also pins literals, so a shallow
// clone, which has no BASE, still checks the behavior, but not the comparison.

const BASE = '8797b0649da34c997ae4f69a398abf11ba88db14'
const work = mkdtempSync(join(tmpdir(), 'zstack-cli-child-'))
const hasBase = spawnSync('git', ['cat-file', '-e', `${BASE}^{commit}`], { cwd: CLI_ROOT }).status === 0

beforeAll(() => {
  if (!hasBase) return
  const tar = spawnSync('git', ['archive', BASE, 'cli/src', 'models.json'], { cwd: join(CLI_ROOT, '..'), maxBuffer: 1 << 28 })
  mkdirSync(join(work, 'base'))
  const r = spawnSync('tar', ['-x', '-C', join(work, 'base')], { input: tar.stdout })
  if (tar.status !== 0 || r.status !== 0) throw new Error('cannot read the base runners from git')
})
afterAll(() => rmSync(work, { recursive: true, force: true }))

type Opts = { stdin?: string; signal?: NodeJS.Signals; path?: string }
type Seen = { stdout: string; stderr: string; rc: number | null; alive: boolean | null; got: string | null }

/** Running, not a zombie that nobody has collected yet. */
const alive = (pid: number) => /^[^Z]/.test(spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim())

/** Runs one verb through the cli.ts under src, which must stay alive by itself, in a fresh directory; the command may write its pid to `pid` and a note to `got`. */
async function run(src: string, verb: 'proof' | 'formal', argv: string[], opts: Opts): Promise<Seen & { ms: number }> {
  const cwd = mkdtempSync(join(work, 'run-'))
  const read = (name: string) => (existsSync(join(cwd, name)) ? readFileSync(join(cwd, name), 'utf8').trim() : '')
  const env = { ...replayEnv(), ...(opts.path === undefined ? {} : { PATH: opts.path }) }
  const start = Date.now()
  const child = spawn(process.execPath, [join(src, 'cli.ts'), 'check', verb, ...argv], { cwd, env, stdio: 'pipe' })
  let stdout = ''
  let stderr = ''
  child.stdout.setEncoding('utf8').on('data', (s) => (stdout += s))
  child.stderr.setEncoding('utf8').on('data', (s) => (stderr += s))
  child.stdin.end(opts.stdin ?? '')
  const closed = new Promise<number | null>((resolve) => child.on('close', resolve))
  if (opts.signal !== undefined) {
    while (read('pid') === '' && Date.now() - start < 10_000) await Bun.sleep(20)
    child.kill(opts.signal)
  }
  const rc = await closed
  const ms = Date.now() - start
  await Bun.sleep(200)
  const pid = Number(read('pid'))
  const left = pid > 0 ? alive(pid) : null
  if (left) process.kill(pid, 'SIGKILL')
  return { stdout, stderr, rc, alive: left, got: read('got') || null, ms }
}

/** The new runner's result, after checking that the base runner's is the same. */
async function same(verb: 'proof' | 'formal', argv: string[], opts: Opts = {}): Promise<Seen & { ms: number }> {
  const [now, base] = await Promise.all([
    run(join(CLI_ROOT, 'src'), verb, argv, opts),
    hasBase ? run(join(work, 'base', 'cli', 'src'), verb, argv, opts) : undefined,
  ])
  if (base !== undefined) {
    const { ms: _now, ...a } = now
    const { ms: _base, ...b } = base
    expect(a).toEqual(b)
  }
  expect(now.stderr).toBe('')
  return now
}

/** The same shell script under both verbs. */
const proof = (script: string, opts?: Opts, ...flags: string[]) => same('proof', [...flags, '--', script], opts)
const formal = (script: string, opts?: Opts, ...flags: string[]) => same('formal', [...flags, '--', 'sh', '-c', script], opts)

describe('child runner: the same as the two runners it replaced', () => {
  test('order: stdout and stderr merge as written', async () => {
    const lines = ['o1', 'e1', 'o2', 'e2', 'o3', 'e3'].map((l) => `    ${l}\n`).join('')
    expect((await proof('for i in 1 2 3; do echo o$i; echo e$i >&2; done; exit 1')).stdout).toContain(lines)
    expect((await formal('for i in 1 2 3; do echo o$i; sleep 0.1; echo e$i >&2; sleep 0.1; done; exit 1')).stdout).toContain(lines)
    // no pause between the streams, new runner only: with a pipe for each, the old one swaps the lines on a busy machine
    const args = ['--violation-match', 'start\\n.*nope.*\\nend', '--', 'sh', '-c', 'echo start; ls /nope; echo end; exit 1']
    for (let i = 0; i < 5; i++) expect((await run(join(CLI_ROOT, 'src'), 'formal', args, {})).rc).toBe(10)
  }, 20_000)

  test('named difference: a script without a #! line runs, as in a shell, where the old runner ended with an error', async () => {
    const script = join(work, 'plain')
    writeFileSync(script, 'echo ran; exit 7\n', { mode: 0o755 })
    const r = await run(join(CLI_ROOT, 'src'), 'formal', ['--', script], {})
    expect(r.stdout).toContain('spec error (exit 7)\n    ran\n')
    writeFileSync(script, '')
    expect((await run(join(CLI_ROOT, 'src'), 'formal', ['--expect', 'pass', '--', script], {})).stdout).toContain('tool missing')
  })

  test('a spawn that fails is an error, not a missing tool', async () => {
    await expect(runChild(['true', 'x'.repeat(200_000)], 5)).rejects.toThrow()
  })

  test('exit code: passed through', async () => {
    expect((await proof('exit 7')).stdout).toContain('FAIL (exit 7)')
    expect((await formal('exit 7')).stdout).toContain('spec error (exit 7)')
    expect((await formal('exit 0')).rc).toBe(0)
  }, 20_000)

  test('missing command: 127, and tool missing', async () => {
    expect((await proof('zstack-cli-no-such-command 2>/dev/null')).stdout).toContain('FAIL (exit 127)')
    expect((await proof('true', { path: '/nonexistent' })).stdout).toContain('FAIL (exit 127)')
    const r = await same('formal', ['--', 'zstack-cli-no-such-command'])
    expect(r.stdout).toContain('tool missing (not found or not executable)')
    expect(r.rc).toBe(30)
  }, 20_000)

  test('killed: a child ended by a signal reports 128 + signal', async () => {
    for (const [signal, rc] of [['KILL', 137], ['TERM', 143]] as const) {
      expect((await proof(`echo a; kill -${signal} $$`)).stdout).toContain(`FAIL (exit ${rc})\n    a\n`)
      expect((await formal(`echo a; kill -${signal} $$`)).stdout).toContain(`inconclusive (killed by SIG${signal})\n    a\n`)
    }
  }, 30_000)

  test('timeout: ends the group, grandchildren included, and keeps the output', async () => {
    const script = 'trap "echo bye; exit 5" TERM; echo early; sh -c "sleep 30 & echo \\$! > pid; wait" & wait'
    for (const [verb, text] of [[proof, 'FAIL (exit 124)'], [formal, 'inconclusive (timeout after 1 s)']] as const) {
      const r = await verb(script, {}, '-t', '1')
      expect(r.stdout).toContain(`${text}\n    early\n    bye\n`)
      expect(r.alive).toBe(false)
      expect(r.ms).toBeLessThan(3500)
    }
  }, 30_000)

  test('grace: a child that ignores SIGTERM is killed 3 s later', async () => {
    for (const verb of [proof, formal]) {
      const r = await verb('trap "" TERM; echo early; sleep 20 & echo $! > pid; wait; echo la""te', {}, '-t', '1')
      expect(r.stdout).toContain('    early\n')
      expect(r.stdout).not.toContain('    late\n')
      expect(r.alive).toBe(false)
      expect(r.ms).toBeGreaterThan(3900)
      expect(r.ms).toBeLessThan(8000)
    }
    // nothing but the child is left to wait for: its output is closed and both limits are over
    const silent = 'trap "" TERM; exec >&- 2>&-; sleep 20'
    expect((await proof(silent, {}, '-t', '1')).stdout).toContain('FAIL (exit 124)')
    expect((await formal(silent, {}, '-t', '1')).stdout).toContain('inconclusive (timeout after 1 s)')
  }, 60_000)

  test('no timeout: -t 0 and a -t past the timer range wait for the child', async () => {
    // the child also closes its output first: its exit code still arrives
    const script = 'exec >&- 2>&-; sleep 1; exit 7'
    for (const t of ['0', '9999999999']) {
      expect((await proof(script, {}, '-t', t)).stdout).toContain('FAIL (exit 7)')
      expect((await formal(script, {}, '-t', t)).stdout).toContain('spec error (exit 7)')
    }
  }, 30_000)

  test('large output: every byte arrives, and no character is split', async () => {
    const script = "echo first; seq 1 200000; yes é | head -n 200000; echo last; exit 3"
    expect((await proof(script)).stdout).toContain('    é\n    last\n')
    const all = 'first\\n1\\n(\\d+\\n){199999}(é\\n){200000}last\\n'
    expect((await formal(script, {}, '--violation-match', all)).rc).toBe(10)
    // one character in two writes
    expect((await formal("printf '\\303'; sleep 0.2; printf '\\251\\n'; exit 3", {}, '--violation-match', '^é$')).rc).toBe(10)
  }, 60_000)

  test('stdin: the child reads the stdin of zstack-cli', async () => {
    expect((await proof('cat', { stdin: 'hello\n' })).stdout).toContain('PASS\n    hello\n')
    expect((await formal('cat', { stdin: 'hello\n' })).stdout).toContain('pass (exit 0)\n    hello\n')
  }, 20_000)

  test('interrupt: a signal to zstack-cli reaches the group, and zstack-cli exits 128 + signal', async () => {
    for (const [signal, rc] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]] as const) {
      // no stderr: zstack-cli may have closed the pipe when the shell reports its stopped sleep
      const script = `exec 2>/dev/null; trap "echo ${signal} > got; exit" ${signal.slice(3)}; echo $$ > pid; while :; do sleep 0.1; done`
      for (const verb of [proof, formal]) {
        const r = await verb(script, { signal })
        expect([r.rc, r.got, r.alive]).toEqual([rc, signal, false])
      }
    }
  }, 60_000)

  test('background: a job the child leaves behind keeps running, and its late output is kept', async () => {
    for (const verb of [proof, formal]) {
      for (const rc of [0, 3]) {
        expect((await verb(`sleep 20 >/dev/null 2>&1 & echo $! > pid; exit ${rc}`)).alive).toBe(true)
        expect((await verb(`(sleep 0.3; echo late) & exit ${rc}`)).stdout).toContain('    late\n')
      }
    }
  }, 60_000)

  test('repeat: a finished command leaves no signal handler that ends zstack-cli before the next one is stopped', async () => {
    const script = 'exec 2>/dev/null; trap "echo next > got; exit" TERM; echo $$ > pid; while :; do sleep 0.1; done'
    const r = await same('proof', ['--', 'true', script], { signal: 'SIGTERM' })
    expect([r.rc, r.got, r.alive]).toEqual([143, 'next', false])
  }, 20_000)
})
