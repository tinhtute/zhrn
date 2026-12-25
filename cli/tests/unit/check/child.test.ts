import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CLI_ROOT, replayEnv } from './replay'

// The shared runner (src/check/child.ts) against the two runners it replaced. Those are
// read from git at BASE, never copied here. Each case also pins literals, so a shallow
// clone, which has no BASE, still checks the behavior, but not the comparison.

const BASE = '8e6b5350'
const work = mkdtempSync(join(tmpdir(), 'zhrn-child-'))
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

const alive = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

/** Runs one verb of the runners under src in a fresh directory; the command may write its pid to `pid` and a note to `got`. */
async function run(src: string, verb: 'proof' | 'formal', argv: string[], opts: Opts): Promise<Seen & { ms: number }> {
  const cwd = mkdtempSync(join(work, 'run-'))
  const read = (name: string) => (existsSync(join(cwd, name)) ? readFileSync(join(cwd, name), 'utf8').trim() : '')
  const name = verb === 'proof' ? 'runProof' : 'runFormal'
  const main = join(cwd, 'main.ts')
  writeFileSync(main, `import { ${name} } from ${JSON.stringify(join(src, 'check', verb))}\nprocess.exitCode = await ${name}(${JSON.stringify(argv)})\n`)
  const env = { ...replayEnv(), ...(opts.path === undefined ? {} : { PATH: opts.path }) }
  const start = Date.now()
  const child = spawn(process.execPath, [main], { cwd, env, stdio: 'pipe' })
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
  }, 20_000)

  test('exit code: passed through', async () => {
    expect((await proof('exit 7')).stdout).toContain('FAIL (exit 7)')
    expect((await formal('exit 7')).stdout).toContain('spec error (exit 7)')
    expect((await formal('exit 0')).rc).toBe(0)
  }, 20_000)

  test('missing command: 127, and tool missing', async () => {
    expect((await proof('zhrn-no-such-command 2>/dev/null')).stdout).toContain('FAIL (exit 127)')
    expect((await proof('true', { path: '/nonexistent' })).stdout).toContain('FAIL (exit 127)')
    const r = await same('formal', ['--', 'zhrn-no-such-command'])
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
  }, 40_000)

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

  test('stdin: the child reads the stdin of zhrn', async () => {
    expect((await proof('cat', { stdin: 'hello\n' })).stdout).toContain('PASS\n    hello\n')
    expect((await formal('cat', { stdin: 'hello\n' })).stdout).toContain('pass (exit 0)\n    hello\n')
  }, 20_000)

  test('interrupt: a signal to zhrn reaches the group, and zhrn exits 128 + signal', async () => {
    for (const [signal, rc] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]] as const) {
      const script = `trap "echo ${signal} > got; exit" ${signal.slice(3)}; echo $$ > pid; while :; do sleep 0.1; done`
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

  test('repeat: a finished command leaves no signal handler that ends zhrn before the next one is stopped', async () => {
    const script = 'trap "echo next > got; exit" TERM; echo $$ > pid; while :; do sleep 0.1; done'
    const r = await same('proof', ['--', 'true', script], { signal: 'SIGTERM' })
    expect([r.rc, r.got, r.alive]).toEqual([143, 'next', false])
  }, 20_000)
})

test('split release build: only `check proof` and `check formal` load Effect', async () => {
  const outfile = join(work, 'zhrn')
  // The kind of binary a release ships, with one line added to Effect's core that reports its load.
  const built = await Bun.build({
    entrypoints: [join(CLI_ROOT, 'src', 'cli.ts')],
    splitting: true,
    compile: { outfile, autoloadDotenv: false, autoloadBunfig: false },
    plugins: [
      {
        name: 'mark-effect',
        setup(build) {
          build.onLoad({ filter: /[\\/]effect[\\/]dist[\\/]internal[\\/]effect\.js$/ }, async ({ path }) => ({
            contents: `${await Bun.file(path).text()}\nprocess.stderr.write('EFFECT LOADED\\n')\n`,
            loader: 'js',
          }))
        },
      },
    ],
  })
  expect(built.success).toBe(true)
  const loads = (...argv: string[]) => {
    const r = spawnSync(outfile, argv, { cwd: join(CLI_ROOT, '..'), env: replayEnv(), encoding: 'utf8' })
    expect(r.error).toBeUndefined()
    return r.stderr.includes('EFFECT LOADED')
  }
  expect(loads('check', 'proof', '--', 'true')).toBe(true)
  expect(loads('check', 'formal', '--', 'true')).toBe(true)
  for (const argv of [['--version'], ['plan', '--help'], ['plan', 'next'], ['plan', 'guard', '--staged'], ['plan', 'guard', '--range', 'HEAD..HEAD'], ['check', '--help'], ['check', 'risk', 'HEAD', 'HEAD'], ['check', 'worktree']]) {
    expect([argv, loads(...argv)]).toEqual([argv, false])
  }
}, 60_000)
