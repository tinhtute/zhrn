import { describe, expect, test } from 'bun:test'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DEFAULT_TIMEOUT } from '../../../src/check/proof'
import { CLI_ROOT, replayEnv } from './replay'

// `zhrn check proof` against the retired record-check script (no goldens: parity is
// the script's observable stdout and exit code, pinned as literals below).
// Named differences, and the only ones allowed:
//   1. the timeout is enforced in process, so the script's `no timeout/gtimeout`
//      warning (stderr) never appears and a slow command is always killed (rc 124);
//   2. the usage line and -h text name `zhrn check proof`;
//   3. a -t value that is not a non-negative number is a usage error (rc 2).

const PROOF = join(CLI_ROOT, 'src', 'check', 'proof.ts')

function zhrn(argv: string[], env: Record<string, string> = replayEnv()) {
  const code = `import { runProof } from ${JSON.stringify(PROOF)}; process.exitCode = await runProof(${JSON.stringify(argv)})`
  const r = spawnSync(process.execPath, ['-e', code], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  return { stdout: r.stdout, stderr: r.stderr, rc: r.status }
}

const PASSED = (n: number) => `\n✅ ${n} proof command(s) passed — safe to cite in a Validation entry.\n`
const FAILED = (f: number, n: number) =>
  `\n❌ ${f} of ${n} proof command(s) failed — do not write an APPROVED entry citing these.\n`

describe('zhrn check proof: record-check semantics', () => {
  test('a passing command exits 0 and prints PASS', () => {
    const r = zhrn(['--', 'true'])
    expect(r.rc).toBe(0)
    expect(r.stdout).toBe(`🧪 proof: true\n✅ PASS\n${PASSED(1)}`)
    expect(r.stderr).toBe('')
  })

  test('a failing command exits 1, prints its exit code and an indented empty tail', () => {
    const r = zhrn(['--', 'false'])
    expect(r.rc).toBe(1)
    expect(r.stdout).toBe(`🧪 proof: false\n❌ FAIL (exit 1)\n    \n${FAILED(1, 1)}`)
  })

  test('any failure among several fails the run, and every command still runs', () => {
    const r = zhrn(['--', 'exit 3', 'echo ok'])
    expect(r.rc).toBe(1)
    expect(r.stdout).toBe(`🧪 proof: exit 3\n❌ FAIL (exit 3)\n    \n🧪 proof: echo ok\n✅ PASS\n    ok\n${FAILED(1, 2)}`)
  })

  test('stdout and stderr merge in order; PASS keeps the last 3 lines, FAIL the last 10', () => {
    const pass = zhrn(['--', 'echo a; echo b >&2; echo c; echo d >&2; printf "\\n\\n"'])
    expect(pass.stdout).toContain('✅ PASS\n    b\n    c\n    d\n\n✅ 1')
    const fail = zhrn(['--', 'seq 1 12; echo e >&2; exit 4'])
    expect(fail.stdout).toContain(`❌ FAIL (exit 4)\n${[4, 5, 6, 7, 8, 9, 10, 11, 12, 'e'].map((l) => `    ${l}\n`).join('')}\n❌`)
  })

  test('each command runs through sh -c', () => {
    const r = zhrn(['--', 'x=1; [ "$x" = 1 ] && echo "$0"'])
    expect(r.rc).toBe(0)
    expect(r.stdout).toContain('✅ PASS\n    sh\n')
  })

  test('a signal-killed command reports 128 + signo', () => {
    const r = zhrn(['--', 'kill -9 $$'])
    expect(r.rc).toBe(1)
    expect(r.stdout).toContain('❌ FAIL (exit 137)')
  })

  test('-t kills a slow command with its process group and reports exit 124', () => {
    const start = Date.now()
    const r = zhrn(['-t', '1', '--', 'echo early; sleep 30; echo late'])
    expect(Date.now() - start).toBeLessThan(10_000)
    expect(r.rc).toBe(1)
    expect(r.stdout).toBe(`🧪 proof: echo early; sleep 30; echo late\n❌ FAIL (exit 124)\n    early\n${FAILED(1, 1)}`)
  })

  test('-t ends a command that ignores SIGTERM: SIGKILL to the group after the grace', () => {
    const start = Date.now()
    const r = zhrn(['-t', '1', '--', 'trap "" TERM; echo early; sleep 9; echo la""te'])
    expect(Date.now() - start).toBeLessThan(7_000)
    expect(r.rc).toBe(1)
    expect(r.stdout).toContain('❌ FAIL (exit 124)\n    early\n')
    expect(r.stdout).not.toContain('late')
  }, 20_000)

  test('-t5 form, last -t wins, and options stop at the first command', () => {
    expect(zhrn(['-t9', '-t1', 'sleep 30']).stdout).toContain('FAIL (exit 124)')
    const after = zhrn(['true', '-t'])
    expect(after.stdout).toStartWith('🧪 proof: true\n✅ PASS\n🧪 proof: -t\n❌ FAIL')
    expect(after.rc).toBe(1)
  })

  test('the default timeout is 300 s: a command past 1 s is not killed', () => {
    expect(DEFAULT_TIMEOUT).toBe(300)
    const r = zhrn(['--', 'sleep 2; echo done'])
    expect(r.rc).toBe(0)
    expect(r.stdout).toContain('    done\n')
    expect(zhrn(['-h']).stdout).toContain('5-minute timeout per command')
  })

  test('usage errors exit 2 with the usage line on stderr', () => {
    for (const argv of [[], ['--'], ['-t'], ['-t', '1'], ['-x', '--', 'true'], ['-t', 'abc', '--', 'true'], ['-t', '-1', 'true'], ['-t', '5s', '--', 'true'], ['-t', '1m', '--', 'true'], ['-t', '1e3', '--', 'true'], ['-t5s', '--', 'true']]) {
      const r = zhrn(argv)
      expect(r.rc, JSON.stringify(argv)).toBe(2)
      expect(r.stdout).toBe('')
      expect(r.stderr).toBe('usage: zhrn check proof [-t seconds] -- cmd...\n')
    }
  })

  test('-h prints help and exits 0', () => {
    const r = zhrn(['-h'])
    expect(r.rc).toBe(0)
    expect(r.stdout).toContain('Usage: zhrn check proof [-t SECONDS] -- "cmd1" "cmd2" ...')
  })

  test('-t 0 disables the timeout, and a -t past the timer range does not fire early', () => {
    expect(zhrn(['-t', '0', '--', 'sleep 2; echo done']).stdout).toContain('✅ PASS\n    done\n')
    expect(zhrn(['-t', '9999999999', '--', 'sleep 1; echo done']).stdout).toContain('✅ PASS\n    done\n')
  })

  test('a signal to zhrn is forwarded to the running proof group', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'zhrn-proof-'))
    try {
      const pidFile = join(dir, 'pid')
      const code = `import { runProof } from ${JSON.stringify(PROOF)}; process.exitCode = await runProof(['--', 'sleep 30 & echo $! > ${pidFile}; wait'])`
      const child = spawn(process.execPath, ['-e', code], { env: replayEnv(), stdio: 'ignore' })
      const until = Date.now() + 5000
      while (!existsSync(pidFile) || readFileSync(pidFile, 'utf8').trim() === '') {
        if (Date.now() > until) throw new Error('proof never started')
        await Bun.sleep(20)
      }
      const sleeper = Number(readFileSync(pidFile, 'utf8').trim())
      const exited = new Promise<number | null>((resolve) => child.on('exit', (c) => resolve(c)))
      child.kill('SIGTERM')
      expect(await exited).toBe(143)
      await Bun.sleep(100)
      // gone, or a zombie that nobody has collected yet
      expect(spawnSync('ps', ['-o', 'stat=', '-p', String(sleeper)], { encoding: 'utf8' }).stdout.trim()).toMatch(/^(Z.*)?$/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('isolated PATH (only sh): passes with no warning, and the timeout still holds', () => {
    const bin = mkdtempSync(join(tmpdir(), 'zhrn-proof-'))
    try {
      symlinkSync(spawnSync('sh', ['-c', 'command -v sh'], { encoding: 'utf8' }).stdout.trim(), join(bin, 'sh'))
      const env = { ...replayEnv(), PATH: bin }
      const ok = zhrn(['--', 'true'], env)
      expect(ok.rc).toBe(0)
      expect(ok.stdout).toContain('✅ PASS')
      expect(ok.stderr).toBe('')
      const slow = zhrn(['-t', '1', '--', 'while :; do :; done'], env)
      expect(slow.rc).toBe(1)
      expect(slow.stdout).toContain('❌ FAIL (exit 124)')
    } finally {
      rmSync(bin, { recursive: true, force: true })
    }
  })
})

// stdout and rc of the retired record-check script for these argv, captured from it
// before its deletion (replayEnv, macOS): the side-by-side run, pinned as literals.
describe('zhrn check proof: pinned outputs of the retired record-check script', () => {
  const cases: [string[], string, number][] = [
    [['--', 'true'], `🧪 proof: true\n✅ PASS\n${PASSED(1)}`, 0],
    [['--', 'false'], `🧪 proof: false\n❌ FAIL (exit 1)\n    \n${FAILED(1, 1)}`, 1],
    [
      ['--', 'echo a; echo b >&2; seq 1 20', 'exit 3', 'printf "x\\n\\n\\n"'],
      `🧪 proof: echo a; echo b >&2; seq 1 20\n✅ PASS\n    18\n    19\n    20\n🧪 proof: exit 3\n❌ FAIL (exit 3)\n    \n🧪 proof: printf "x\\n\\n\\n"\n✅ PASS\n    x\n${FAILED(1, 3)}`,
      1,
    ],
    [
      ['--', 'seq 1 15 >&2; exit 2'],
      `🧪 proof: seq 1 15 >&2; exit 2\n❌ FAIL (exit 2)\n${[6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map((l) => `    ${l}\n`).join('')}${FAILED(1, 1)}`,
      1,
    ],
    [['-t', '30', '--', 'echo hi'], `🧪 proof: echo hi\n✅ PASS\n    hi\n${PASSED(1)}`, 0],
    [['-t30', 'echo hi', 'true'], `🧪 proof: echo hi\n✅ PASS\n    hi\n🧪 proof: true\n✅ PASS\n${PASSED(2)}`, 0],
    [['--', 'kill -9 $$'], `🧪 proof: kill -9 $$\n❌ FAIL (exit 137)\n    \n${FAILED(1, 1)}`, 1],
  ]
  for (const [argv, stdout, rc] of cases) {
    test(`stdout and rc match: ${JSON.stringify(argv)}`, () => {
      const got = zhrn(argv)
      expect(got.rc).toBe(rc)
      expect(got.stdout).toBe(stdout)
    })
  }

  for (const argv of [[], ['--'], ['-t'], ['-x', 'true']]) {
    test(`usage rc matches: ${JSON.stringify(argv)}`, () => {
      expect(zhrn(argv).rc).toBe(2)
    })
  }
})
