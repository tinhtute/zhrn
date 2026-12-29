import { afterAll, describe, expect, test } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { chmodSync, lstatSync, mkdirSync, readFileSync, statSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { activePhase, appendToLog, baseFromLog, gateCommands } from '../../../src/plan/baseline'
import { PLAN_HELP } from '../../../src/plan/index'
import { lockPath } from '../../../src/plan/verbs'
import { removeTempDirs, tempDir } from '../../helpers'

const SHA = '19352c5879245dffe905b540e2a97f63cd5f22b8'
const OTHER = 'be78e52b8c8242d0b7b0c8ec15ff1bb5525f470b'

function plan(logLines: string[]): string {
  return ['# demo', '', '## Log', ...logLines, '', '## Validation', ''].join('\n')
}

describe('baseFromLog', () => {
  test('derives the first baseline SHA and its first non-zero rc (the swarm Log shape)', () => {
    const result = baseFromLog(plan([
      `- 2026-12-08T05:31:00Z — sync — decision — baseline: ${SHA} grep -q notice rc=1`,
      `- 2026-12-08T05:31:10Z — sync — decision — baseline: ${SHA} cd cli && bun test rc=0`,
    ]))
    expect(result).toEqual({ ok: true, sha: SHA, rc: 1, lines: 2 })
  })

  test('a later baseline naming another SHA leaves the first SHA unchanged', () => {
    const result = baseFromLog(plan([
      `- 2026-12-08T05:31:00Z — sync — decision — baseline: ${SHA} first rc=1`,
      `- 2026-12-08T06:00:00Z — build — decision — baseline: ${OTHER} later rc=0`,
    ]))
    expect(result).toEqual({ ok: true, sha: SHA, rc: 1, lines: 1 })
  })

  test('rc is 0 when every baseline for the first SHA passed', () => {
    const result = baseFromLog(plan([
      `- 2026-12-08T05:31:00Z — sync — decision — baseline: ${SHA} first rc=0`,
      `- 2026-12-08T05:31:10Z — sync — decision — baseline: ${SHA} second rc=0`,
    ]))
    expect(result).toEqual({ ok: true, sha: SHA, rc: 0, lines: 2 })
  })

  test('a missing ## Log heading is a reason', () => {
    expect(baseFromLog('# demo\n')).toEqual({ ok: false, reason: 'no-log' })
  })

  test('a Log without a baseline line is a reason', () => {
    expect(baseFromLog(plan(['- 2026-12-08T00:00:00Z — sync — decision — no baseline here']))).toEqual({ ok: false, reason: 'no-baseline' })
  })

  test('the derived rc above 255 is a reason', () => {
    expect(baseFromLog(plan([
      `- 2026-12-08T05:31:00Z — sync — decision — baseline: ${SHA} first rc=999`,
    ]))).toEqual({ ok: false, reason: 'rc-above-255', rc: 999 })
  })

  test('baseline lines outside ## Log do not count', () => {
    const text = ['# demo', '', '## Notes', `- baseline: ${SHA} x rc=1`, '', '## Log', '- no baseline', ''].join('\n')
    expect(baseFromLog(text)).toEqual({ ok: false, reason: 'no-baseline' })
  })

  test('a baseline needs a complete lowercase SHA-1 or SHA-256 id', () => {
    for (const sha of ['a'.repeat(39), 'a'.repeat(41), 'a'.repeat(63), 'a'.repeat(65), 'A'.repeat(64)]) {
      expect(baseFromLog(plan([`- baseline: ${sha} x rc=0`]))).toEqual({ ok: false, reason: 'no-baseline' })
    }
  })
})

// ── zstack-cli plan baseline (R15): replays the retired baseline script's goldens ──

const CLI_ROOT = resolve(import.meta.dir, '..', '..', '..')
const CLI = join(CLI_ROOT, 'src', 'cli.ts')
const GOLDEN = join(CLI_ROOT, 'tests', 'fixtures', 'baseline')
const ACTIVE = '.monows/plans/active'

interface Golden {
  argv: string[]
  env: Record<string, string>
  stdout: string
  stderr: string
  rc: number
  plan_after?: string
}

const golden = (name: string): Golden => JSON.parse(readFileSync(join(GOLDEN, name), 'utf8')) as Golden

afterAll(removeTempDirs)

/** The manifest env: inherited env minus every GIT_* variable, plus the case's fixed values. */
function env(extra: Record<string, string> = {}): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(process.env)) if (v !== undefined && !k.startsWith('GIT_')) out[k] = v
  return { ...out, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', LC_ALL: 'C', TZ: 'UTC', ...extra }
}

/** <TMP>/repo built by the golden recipe repo.sh (AGENTS.md and plan.md committed). */
function recipeRepo(): { tmp: string; repo: string } {
  const tmp = tempDir('zstack-cli-baseline-')
  const repo = join(tmp, 'repo')
  mkdirSync(repo)
  const r = spawnSync('bash', [join(GOLDEN, 'repo.sh')], { cwd: tmp, env: env({ REPO: repo }), encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`repo.sh failed: ${r.stderr}`)
  return { tmp, repo }
}

function git(repo: string, ...args: string[]): string {
  const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: repo, env: env(), encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`)
  return r.stdout.trim()
}

/** A plan under .monows/plans/active/ (zstack-cli selects by slug, not by file). */
function activePlan(repo: string, slug: string, text: string): string {
  mkdirSync(join(repo, ACTIVE), { recursive: true })
  const path = join(repo, ACTIVE, `${slug}.md`)
  writeFileSync(path, text)
  return path
}

function baseline(repo: string, args: string[], extra: Record<string, string> = {}): { stdout: string; stderr: string; rc: number | null } {
  const r = spawnSync(process.execPath, [CLI, 'plan', 'baseline', ...args], { cwd: repo, env: env(extra), encoding: 'utf8' })
  return { stdout: r.stdout, stderr: r.stderr, rc: r.status }
}

/** The manifest placeholders: <SHA> for the temp repo HEAD, <UTC> for an appended line's timestamp. */
function normalise(text: string, sha: string): string {
  return text
    .replace(/^- \d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ( — [^\n]* — decision — baseline: )/gm, '- <UTC>$1')
    .split(sha)
    .join('<SHA>')
}

const PLAN_BEFORE = (): string => readFileSync(join(GOLDEN, 'plan-before.md'), 'utf8')
const UTC = /^- \d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ — /

describe('zstack-cli plan baseline: goldens', () => {
  test('--list replays baseline-list.json: the Gate Commands, no plan needed', () => {
    const g = golden('baseline-list.json')
    const { repo } = recipeRepo()
    expect(baseline(repo, g.argv, g.env)).toEqual({ stdout: g.stdout, stderr: g.stderr, rc: g.rc })
  })

  test('append replays baseline-append.json; intended difference: --plan <TMP>/plan.md becomes the active plan, selected without --plan', () => {
    const g = golden('baseline-append.json')
    expect(g.argv.slice(0, 2)).toEqual(['--plan', '<TMP>/plan.md'])
    const { repo } = recipeRepo()
    const path = activePlan(repo, 'plan', PLAN_BEFORE())
    const sha = git(repo, 'rev-parse', 'HEAD')
    const r = baseline(repo, g.argv.slice(2), g.env)
    expect({ stdout: normalise(r.stdout, sha), stderr: r.stderr, rc: r.rc }).toEqual({ stdout: g.stdout, stderr: g.stderr, rc: g.rc })
    expect(normalise(readFileSync(path, 'utf8'), sha)).toBe(g.plan_after as string)
    expect(r.stdout.split('\n').filter(Boolean).every((line) => UTC.test(line))).toBe(true)
  })

  test('--plan <slug> picks the same plan; --plan <file>, the script form, is a usage error (intended difference)', () => {
    const g = golden('baseline-append.json')
    const { tmp, repo } = recipeRepo()
    const path = activePlan(repo, 'plan', PLAN_BEFORE())
    const sha = git(repo, 'rev-parse', 'HEAD')
    const asFile = baseline(repo, ['--plan', join(tmp, 'plan.md'), ...g.argv.slice(2)], g.env)
    expect(asFile.rc).toBe(2)
    expect(asFile.stdout).toBe('')
    expect(readFileSync(path, 'utf8')).toBe(PLAN_BEFORE())
    const r = baseline(repo, ['--plan', 'plan', ...g.argv.slice(2)], g.env)
    expect(r.rc).toBe(0)
    expect(normalise(readFileSync(path, 'utf8'), sha)).toBe(g.plan_after as string)
  })

  test('the appended lines are what baseFromLog (zstack-cli plan base, the BASELINE guard) accepts', () => {
    const { repo } = recipeRepo()
    const path = activePlan(repo, 'plan', PLAN_BEFORE())
    const sha = git(repo, 'rev-parse', 'HEAD')
    expect(baseline(repo, ['--', 'true', 'exit 7', 'exit 0']).rc).toBe(0)
    expect(baseFromLog(readFileSync(path, 'utf8'))).toEqual({ ok: true, sha, rc: 7, lines: 3 })
  })
})

describe('zstack-cli plan baseline: cases', () => {
  test('no AGENTS.md and no -- cmd: exit 2, nothing run', () => {
    const repo = tempDir('zstack-cli-baseline-')
    git(repo, 'init', '-q')
    const r = baseline(repo, [])
    expect(r).toEqual({ stdout: '', stderr: 'baseline: no AGENTS.md and no -- cmd given\n', rc: 2 })
  })

  test('an AGENTS.md without ## Gate Commands: exit 2', () => {
    const repo = tempDir('zstack-cli-baseline-')
    git(repo, 'init', '-q')
    writeFileSync(join(repo, 'AGENTS.md'), '# Agents\n\n## Other\n\n```bash\necho not a gate\n```\n')
    expect(baseline(repo, ['--list'])).toEqual({ stdout: '', stderr: 'baseline: no gate commands found\n', rc: 2 })
  })

  test('a plan without ## Log: exit 2, the commands never run', () => {
    const { repo } = recipeRepo()
    const path = activePlan(repo, 'plan', '# Plan\n\n- active_phase: `demo`\n\n## Notes\n')
    const r = baseline(repo, ['--', 'touch ran'])
    expect(r.rc).toBe(2)
    expect(r.stderr).toBe(`baseline: ${ACTIVE}/plan.md has no ## Log section\n`)
    expect(spawnSync('test', ['-e', join(repo, 'ran')]).status).toBe(1)
    expect(readFileSync(path, 'utf8')).toBe('# Plan\n\n- active_phase: `demo`\n\n## Notes\n')
  })

  test('a plan with two ## Log sections: exit 2 naming the second, the commands never run, the plan unchanged (two-logs)', () => {
    const { repo } = recipeRepo()
    const body = '# Plan\n\n- active_phase: `demo`\n\n## Log\n\n- a\n\n## Notes\n\n## Log\n\n- b\n'
    const path = activePlan(repo, 'plan', body)
    const r = baseline(repo, ['--', 'touch ran'])
    expect(r.rc).toBe(2)
    expect(r.stderr).toBe(`baseline: ${ACTIVE}/plan.md has two ## Log sections (second at line 11)\n`)
    expect(spawnSync('test', ['-e', join(repo, 'ran')]).status).toBe(1)
    expect(readFileSync(path, 'utf8')).toBe(body)
  })

  test('a closed or abandoned plan: refused, the commands never run, the plan unchanged', () => {
    const { repo } = recipeRepo()
    const sha = git(repo, 'rev-parse', 'HEAD')
    for (const [end, says] of [[`close: ${sha}`, 'close: plan closed'], [`abandon: ${sha}\towner dropped it`, 'abandon: plan abandoned']] as const) {
      const text = `---\nzhrn-plan: 1\nlane: normal\nbase: ${sha} rc=0\nphase: demo\np: demo 1 output,unit\tbun test\n${end}\n---\n${PLAN_BEFORE()}`
      const path = activePlan(repo, 'plan', text)
      const r = baseline(repo, ['--', 'touch ran'])
      expect([r.rc, r.stdout]).toEqual([1, ''])
      expect(r.stderr).toBe(`refused: ${says} at ${sha.slice(0, 7)}; next: zstack-cli plan status\n`)
      expect(spawnSync('test', ['-e', join(repo, 'ran')]).status).toBe(1)
      expect(readFileSync(path, 'utf8')).toBe(text)
    }
  })

  test('a plan abandoned while the commands run: refused under the lock, no entry written', () => {
    const { repo } = recipeRepo()
    const sha = git(repo, 'rev-parse', 'HEAD')
    const text = `---\nzhrn-plan: 1\nlane: normal\nbase: ${sha} rc=0\nphase: demo\np: demo 1 output,unit\tbun test\n---\n${PLAN_BEFORE()}`
    const path = activePlan(repo, 'plan', text)
    const r = baseline(repo, ['--', `'${process.execPath}' '${CLI}' plan abandon --reason dropped`])
    expect([r.rc, r.stdout]).toEqual([1, ''])
    expect(r.stderr).toContain('rc=0\nrefused: abandon: plan abandoned at ' + sha.slice(0, 7))
    expect(readFileSync(path, 'utf8')).toBe(text.replace('\tbun test\n---\n', `\tbun test\nabandon: ${sha}\tdropped\n---\n`))
  })

  test('several active plans without --plan: exit 2; --plan <slug> picks one and leaves the other alone', () => {
    const { repo } = recipeRepo()
    const a = activePlan(repo, 'alpha', PLAN_BEFORE())
    const b = activePlan(repo, 'beta', PLAN_BEFORE())
    const r = baseline(repo, ['--', 'true'])
    expect(r.rc).toBe(2)
    expect(r.stderr).toMatch(/^refused: --plan: 2 plans are active/)
    expect([readFileSync(a, 'utf8'), readFileSync(b, 'utf8')]).toEqual([PLAN_BEFORE(), PLAN_BEFORE()])
    expect(baseline(repo, ['--plan', 'beta', '--', 'true']).rc).toBe(0)
    expect(readFileSync(a, 'utf8')).toBe(PLAN_BEFORE())
    expect(readFileSync(b, 'utf8')).toContain(' — demo — decision — baseline: ')
  })

  test('no active plan, or not inside a repository: exit 2', () => {
    const { tmp, repo } = recipeRepo()
    expect(baseline(repo, ['--', 'true']).rc).toBe(2)
    const outside = baseline(tmp, ['--', 'true'], { GIT_CEILING_DIRECTORIES: tmp })
    expect(outside).toEqual({ stdout: '', stderr: 'baseline: not inside a git repository\n', rc: 2 })
  })

  test('no HEAD commit: exit 2', () => {
    const repo = tempDir('zstack-cli-baseline-')
    git(repo, 'init', '-q')
    activePlan(repo, 'plan', PLAN_BEFORE())
    expect(baseline(repo, ['--', 'true'])).toEqual({ stdout: '', stderr: 'baseline: no HEAD commit to baseline\n', rc: 2 })
  })

  test('a failing command is recorded with its rc and the verb still exits 0', () => {
    const { repo } = recipeRepo()
    const path = activePlan(repo, 'plan', PLAN_BEFORE())
    const r = baseline(repo, ['--', 'echo oops >&2; exit 42'])
    expect(r.rc).toBe(0)
    expect(r.stderr).toBe('🧪 baseline: echo oops >&2; exit 42\noops\n   rc=42\n')
    expect(r.stdout).toMatch(/ — demo — decision — baseline: [0-9a-f]{40} echo oops >&2; exit 42 rc=42\n$/)
    expect(readFileSync(path, 'utf8')).toContain(r.stdout)
  })

  test('active_phase none, or no active_phase line, records phase plan', () => {
    const { repo } = recipeRepo()
    const path = activePlan(repo, 'plan', PLAN_BEFORE().replace('`demo`', '`none`'))
    const r = baseline(repo, ['--', 'true'])
    expect(r.stdout).toMatch(/^- \S+ — plan — decision — baseline: /)
    expect(readFileSync(path, 'utf8')).toContain(r.stdout)
    expect(activePhase('# p\n\n## Log\n')).toBe('plan')
  })

  test('words after -- are commands, even one that looks like --plan', () => {
    const { repo } = recipeRepo()
    activePlan(repo, 'plan', PLAN_BEFORE())
    const r = baseline(repo, ['--', 'echo --plan x'])
    expect(r.rc).toBe(0)
    expect(r.stderr).toBe('🧪 baseline: echo --plan x\n--plan x\n   rc=0\n')
  })

  test('commands run unlocked, the append waits on the plan lock: a held lock refuses with 1 and leaves the plan as it was', () => {
    const { repo } = recipeRepo()
    const path = activePlan(repo, 'plan', PLAN_BEFORE())
    writeFileSync(lockPath(path), `${process.pid}\n`)
    const r = baseline(repo, ['--', 'touch ran'])
    expect(r.rc).toBe(1)
    expect(r.stderr).toMatch(/^🧪 baseline: touch ran\n {3}rc=0\nrefused: /)
    expect(spawnSync('test', ['-e', join(repo, 'ran')]).status).toBe(0)
    expect(readFileSync(path, 'utf8')).toBe(PLAN_BEFORE())
  })

  test('README.md in active/ is not a plan: the one real plan is picked (intended difference; the script counts it)', () => {
    const { repo } = recipeRepo()
    const path = activePlan(repo, 'plan', PLAN_BEFORE())
    writeFileSync(join(repo, ACTIVE, 'README.md'), '# Active plans\n')
    const r = baseline(repo, ['--', 'true'])
    expect(r.rc).toBe(0)
    expect(readFileSync(path, 'utf8')).toContain(r.stdout)
  })

  test('a read-only plan refuses with 1 before any command runs, and stays as it was', () => {
    const { repo } = recipeRepo()
    const path = activePlan(repo, 'plan', PLAN_BEFORE())
    chmodSync(path, 0o444)
    const r = baseline(repo, ['--', 'touch ran'])
    expect(r.rc).toBe(1)
    expect(r.stdout).toBe('')
    expect(r.stderr).toMatch(/^refused: /)
    expect(spawnSync('test', ['-e', join(repo, 'ran')]).status).toBe(1)
    expect(readFileSync(path, 'utf8')).toBe(PLAN_BEFORE())
  })

  test('a read-only active/ directory refuses with 1 before any command runs', () => {
    const { repo } = recipeRepo()
    const path = activePlan(repo, 'plan', PLAN_BEFORE())
    chmodSync(join(repo, ACTIVE), 0o555)
    try {
      const r = baseline(repo, ['--', 'touch ran'])
      expect(r.rc).toBe(1)
      expect(r.stderr).toMatch(/^refused: /)
      expect(spawnSync('test', ['-e', join(repo, 'ran')]).status).toBe(1)
      expect(readFileSync(path, 'utf8')).toBe(PLAN_BEFORE())
    } finally {
      chmodSync(join(repo, ACTIVE), 0o755)
    }
  })

  test('named difference: the atomic rename resets the mode and replaces a symlinked plan (the script wrote in place)', () => {
    const { repo } = recipeRepo()
    const path = activePlan(repo, 'plan', PLAN_BEFORE())
    chmodSync(path, 0o600)
    expect(baseline(repo, ['--', 'true']).rc).toBe(0)
    expect(statSync(path).mode & 0o777).toBe(0o666 & ~process.umask())
    const target = join(repo, 'real.md')
    writeFileSync(target, PLAN_BEFORE())
    unlinkSync(path)
    symlinkSync(target, path)
    expect(baseline(repo, ['--', 'true']).rc).toBe(0)
    expect(lstatSync(path).isSymbolicLink()).toBe(false)
    expect(readFileSync(target, 'utf8')).toBe(PLAN_BEFORE())
    expect(readFileSync(path, 'utf8')).toContain(' — decision — baseline: ')
  })

  test('an unknown flag is a usage error', () => {
    const { repo } = recipeRepo()
    expect(baseline(repo, ['--bogus']).rc).toBe(2)
  })

  test('zstack-cli plan --help names baseline', () => {
    expect(PLAN_HELP).toContain('baseline [--list] [-- <cmd>...]')
  })

  test('SHA-256: baseline, base, gate and close keep the full Git commit id', () => {
    const repo = tempDir('zstack-cli-baseline-')
    git(repo, 'init', '-q', '--object-format=sha256')
    git(repo, 'commit', '-q', '--allow-empty', '-m', 'init')
    const sha = git(repo, 'rev-parse', 'HEAD')
    expect(sha).toHaveLength(64)
    const path = activePlan(repo, 'plan', '---\nzhrn-plan: 1\nlane: normal\nphase: main\np: main 1 output,unit\ttest -d .git\n---\n\n## Log\n')
    const run = (...args: string[]) => spawnSync(process.execPath, [CLI, 'plan', ...args], { cwd: repo, env: env(), encoding: 'utf8' })
    const result = baseline(repo, ['--', 'exit 3'])
    expect(result.rc).toBe(0)
    expect(result.stdout).toContain(`baseline: ${sha} exit 3 rc=3`)
    expect(run('base').status).toBe(0)
    const gate = ['gate', 'main', '--verdict', 'APPROVED', '--mode', 'gate', '--judge', 'same-session', '--judge-model', 'test']
    expect(run(...gate, '--sha', sha.slice(0, 63)).status).toBe(2)
    expect(run(...gate, '--sha', sha.slice(0, 40)).status).toBe(2)
    expect(run(...gate, '--sha', sha).status).toBe(0)
    expect(run('close').status).toBe(0)
    const text = readFileSync(path, 'utf8')
    expect(text).toContain(`base: ${sha} rc=3\n`)
    expect(text).toContain(`v: main 1 APPROVED gate same-session test ${sha} `)
    expect(text).toContain(`close: ${sha}\n`)
  })
})

describe('baseline helpers (the script awk and sed, rule for rule)', () => {
  test('gateCommands reads only the ```bash block under ## Gate Commands, skipping comments and blanks', () => {
    const agents = ['## Intro', '```bash', 'nope', '```', '## Gate Commands  ', '', '```bash', '# c', '  ', 'a && b', '  # indented', 'c', '```', 'd'].join('\n')
    expect(gateCommands(agents)).toEqual(['a && b', 'c'])
  })

  test('appendToLog collapses trailing blanks to one before the next heading and keeps inner blanks', () => {
    const plan = ['# p', '## Log', '', '- a', '', '- b', '', '  ', '## Next', 'x'].join('\n') + '\n'
    expect(appendToLog(plan, '- new\n')).toBe(['# p', '## Log', '', '- a', '', '- b', '- new', '', '## Next', 'x', ''].join('\n'))
  })

  test('appendToLog at the end of the file drops trailing blanks and adds no blank line', () => {
    expect(appendToLog('## Log\n- a\n\n\n', '- new\n')).toBe('## Log\n- a\n- new\n')
    expect(appendToLog('## Log', '- new\n')).toBe('## Log\n- new\n')
  })

  test('activePhase takes the first matching line, backticks stripped', () => {
    expect(activePhase('- active_phase:\n  - active_phase: `build` (since T1)\n- active_phase: later\n')).toBe('build')
  })
})

describe('appendToLog with two ## Log sections (two-logs)', () => {
  test('refuses, names the line of the second heading, and returns nothing to write', () => {
    const text = '## Log\n- a\n## Other\n## Log\n- b\n'
    expect(() => appendToLog(text, '- E\n')).toThrow('line 4')
    expect(() => appendToLog(text, '- E\n')).toThrow('two ## Log')
  })
})
