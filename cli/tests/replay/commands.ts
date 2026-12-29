// Runs every zstack-cli command in throwaway repositories and compares its exit code, its output and the
// files it writes with the recorded answers in commands.expected.json (PR 1b, R2 and R3).
//
//   bun tests/replay/commands.ts                compare; exit 0 only when every command has its cases and every answer matches
//   bun tests/replay/commands.ts --src <dir>    judge the cli/ under <dir> instead
//   bun tests/replay/commands.ts --self-test    plant breaks in a scratch copy; each must be caught
//   bun tests/replay/commands.ts --record       write the answers of this checkout; test-behaviour-list.sh refuses a
//                                               changed answer beside a cli/src change unless modules.md allows it
//
// Every command needs a success, a refusal and a usage case, or a line in CANNOT saying why it has none.
// The commands come from the help texts and from the names cli.ts and commands.ts declare.
// Not recorded: the text of zstack-cli runtime detect, which depends on the terminal; its exit code is.
import { spawn, spawnSync } from 'node:child_process'
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'

const ROOT = resolve(import.meta.dir, '..', '..', '..')
const EXPECTED = join(import.meta.dir, 'commands.expected.json')
const FAKE_GH = join(import.meta.dir, '..', 'fixtures', 'pr', 'bin')
const BUDGET_S = 240
const PARALLEL = 6
const GROUPS = ['plan', 'check', 'git', 'pr', 'runtime']

type Kind = 'success' | 'refusal' | 'usage'
/** A shell line, or a zstack-cli argv; every step must exit 0. */
type Step = string | string[]
interface Case {
  id: string
  command: string
  kind: Kind
  before?: Step[]
  argv: string[]
  env?: Record<string, string>
  /** Run in the sandbox root, which is not a repository. */
  outside?: boolean
  /** Record the exit code alone. */
  rcOnly?: boolean
}
interface Answer {
  rc: number
  out: string[]
  err: string[]
  /** Every file the command wrote, by path from the repository; null when it deleted the file. */
  files?: Record<string, string[] | null>
}

// ── The cases ───────────────────────────────────────────────────────────────

const REPO: Step[] = [
  'git init -q -b main',
  "printf 'one\\ntwo\\nthree\\n' >a.txt",
  "printf '# AGENTS.md\\n\\n## Gate Commands\\n\\n\x60\x60\x60bash\\n# a comment\\ntrue\\necho gate\\n\x60\x60\x60\\n' >AGENTS.md",
  'git add -A && git commit -q -m base',
]
const PLAN = '.monows/plans/active/demo.md'
const NEW = ['plan', 'new', 'demo', '--lane', 'normal', '--phase', 'build', '--classes', 'output,unit', '--proof', 'true', '--phase', 'ship', '--after', 'build', '--classes', 'output,unit', '--proof', 'test -f a.txt']
const TINY = ['plan', 'new', 'demo', '--lane', 'tiny', '--phase', 'only', '--classes', 'output', '--proof', 'true']
const gate = (phase: string, verdict = 'APPROVED'): string[] => ['plan', 'gate', phase, '--verdict', verdict, '--mode', 'gate', '--judge', 'same-session', '--judge-model', 'claude-fable-5-2']
const PLANNED: Step[] = [...REPO, NEW]
const LOGGED: Step[] = [...PLANNED, "printf '\\n## Log\\n- first line\\n\\n## Notes\\nkept\\n' >>" + PLAN]
const CLOSED: Step[] = [...REPO, TINY, gate('only'), ['plan', 'close']]
const STAGED: Step[] = [...REPO, TINY, 'git add -A']
const BLOCK_LESS: Step[] = [
  ...REPO,
  'mkdir -p .monows/plans/active',
  "printf -- '---\\nlane: tiny\\nstatus: active\\n---\\n# demo\\n\\n## Phases\\n\\n- phase_slug: \x60only\x60\\n  - phase check: \x60true\x60\\n\\n## Validation\\n\\n## Log\\n- 2026-01-01T00:00:00Z — only — decision — baseline: 1111111111111111111111111111111111111111 true rc=0\\n' >" + PLAN,
]
const NO_BASE: Step[] = [...BLOCK_LESS, "{ printf -- '---\\nzhrn-plan: 1\\nlane: tiny\\nphase: only\\n---\\n'; cat " + PLAN + '; } >next && mv next ' + PLAN]
// A run contract. BASE is the one commit of REPO, GOAL_HASH the contract hash of this Goal: both are fixed, and a
// changed input makes the steps below refuse.
const BASE = '2e5ed47894ed315045fe08dbb2370a4c61a83903'
const GOAL_HASH = 'ebeaecb5ea4a'
const DRAFT: Step[] = [
  ...REPO,
  ['plan', 'new', 'demo', '--lane', 'tiny'],
  "printf '\\n## Goal\\n- outcome: a file\\n- assumptions: none\\n- requirements:\\n  - R1: a.txt is there | acceptance: \x60test -f a.txt\x60 | source: owner\\n\\n## Log\\n' >>" + PLAN,
]
const LOCK = ['plan', 'lock', '--until', 'live', '--decides', 'owner', '--accepts', 'client', '--by', 'agent']
const LOCKED: Step[] = [...DRAFT, [...LOCK, '--confirm', GOAL_HASH]]
const PHASE = ['plan', 'new', 'demo', '--phase', 'only', '--classes', 'output', '--proof', 'test -f a.txt']
const said = (ask: string, by: string, answer = 'yes'): string[] => ['plan', 'answer', ask, answer, '--by', by, '--sha', BASE]
const RUN: Step[] = [...LOCKED, PHASE, gate('only')]
const APPROVED: Step[] = [...RUN, said('deploy', 'owner'), said('accept', 'client')]
const LIVE = (check: string): string[] => ['plan', 'answer', 'live', '--sha', BASE, '--version-cmd', 'echo ' + BASE, '--', check]
const INSTALLED: Step[] = [...REPO, ['install']]
const BRANCHED: Step[] = [...REPO, 'mkdir -p src && seq 5 >src/new.ts && git add -A && git commit -q -m more']
// The fork point holds the always-review list; the branch then commits one file, after the verdict: `gate` itself refuses it once a risky path is there.
const forked = (path: string): Step[] => [
  ...REPO,
  "printf '\\n- Always-review paths: core/**\\n' >>AGENTS.md && git commit -qam policy && git update-ref refs/remotes/origin/main HEAD",
  ['plan', 'new', 'demo', '--lane', 'normal', '--phase', 'build', '--classes', 'output,unit', '--proof', 'test -f a.txt'],
  gate('build'),
  'mkdir core docs && echo x >' + path + ' && git add ' + path + ' && git commit -q -m earlier',
  'git add -A',
]
// A hand-made worktree in the layout --remove accepts, at a path the argv can name.
const RO = '../tmp/verify-ro.demo/tree'
const report = (name: string, reviewer: string, extra = ''): string =>
  'printf \'{"reviewer":"' + reviewer + '","model":"m","base_sha":"b","head_sha":"h","tokens":10,"status":"ok","findings":[{"axis":"Spec","severity":"major","file":"a.txt","line_start":1,"line_end":2,"title":"t"}]' + extra + "}' >" + name
const PANEL = ['check', 'panel', '--base', 'b', '--head', 'h', '--budget', '100']
// Built at run time, so no key-shaped value stands in this file.
const SECRET = 'AKIA' + 'A'.repeat(16)

/** success, refusal and usage of one command, in that order. */
const CASES: Case[] = [
  { id: 'top-version', command: 'zstack-cli', kind: 'success', argv: ['--version'] },
  { id: 'top-help', command: 'zstack-cli', kind: 'success', argv: ['--help'] },
  { id: 'top-none', command: 'zstack-cli', kind: 'usage', argv: [] },
  { id: 'top-unknown', command: 'zstack-cli', kind: 'usage', argv: ['frobnicate'] },

  { id: 'install', command: 'install', kind: 'success', before: REPO, argv: ['install'] },
  { id: 'install-again', command: 'install', kind: 'success', before: INSTALLED, argv: ['install'] },
  { id: 'install-outside', command: 'install', kind: 'refusal', argv: ['install'], outside: true },
  { id: 'install-usage', command: 'install', kind: 'usage', argv: ['install', '--root'] },
  { id: 'install-unknown-argument', command: 'install', kind: 'usage', argv: ['install', '--bogus'] },
  { id: 'update', command: 'update', kind: 'success', before: INSTALLED, argv: ['update'] },
  { id: 'update-check', command: 'update', kind: 'success', before: INSTALLED, argv: ['update', '--check'] },
  { id: 'update-check-drift', command: 'update', kind: 'refusal', before: [...INSTALLED, 'echo edited >>.monows/WORKFLOW.md'], argv: ['update', '--check'] },
  { id: 'update-edited-doc', command: 'update', kind: 'success', before: [...INSTALLED, 'echo edited >>.monows/WORKFLOW.md'], argv: ['update'] },
  { id: 'update-unreadable', command: 'update', kind: 'refusal', before: [...INSTALLED, "printf '\\377\\n' >>AGENTS.md"], argv: ['update'] },
  { id: 'update-usage', command: 'update', kind: 'usage', argv: ['update', '--check', '--force'] },
  { id: 'uninstall', command: 'uninstall', kind: 'success', before: INSTALLED, argv: ['uninstall'] },
  { id: 'uninstall-outside', command: 'uninstall', kind: 'refusal', argv: ['uninstall'], outside: true },
  { id: 'uninstall-usage', command: 'uninstall', kind: 'usage', argv: ['uninstall', '--bogus'] },

  { id: 'plan-help', command: 'plan', kind: 'success', argv: ['plan', '--help'] },
  { id: 'plan-none', command: 'plan', kind: 'usage', argv: ['plan'] },
  { id: 'plan-unknown', command: 'plan', kind: 'usage', argv: ['plan', 'frobnicate'] },
  { id: 'plan-new', command: 'plan new', kind: 'success', before: REPO, argv: NEW },
  { id: 'plan-new-failing-proof', command: 'plan new', kind: 'success', before: REPO, argv: [...TINY, '--proof', 'exit 7'] },
  { id: 'plan-new-exists', command: 'plan new', kind: 'refusal', before: PLANNED, argv: NEW },
  { id: 'plan-new-no-proof', command: 'plan new', kind: 'refusal', before: REPO, argv: ['plan', 'new', 'demo', '--lane', 'tiny', '--phase', 'a', '--classes', 'output'] },
  { id: 'plan-new-usage', command: 'plan new', kind: 'usage', before: REPO, argv: ['plan', 'new', 'demo'] },
  { id: 'plan-new-draft', command: 'plan new', kind: 'success', before: REPO, argv: ['plan', 'new', 'demo', '--lane', 'tiny'] },
  { id: 'plan-new-phases', command: 'plan new', kind: 'success', before: LOCKED, argv: PHASE },
  { id: 'plan-new-no-acceptance', command: 'plan new', kind: 'refusal', before: LOCKED, argv: ['plan', 'new', 'demo', '--phase', 'only', '--classes', 'output', '--proof', 'true'] },
  { id: 'plan-lock', command: 'plan lock', kind: 'success', before: DRAFT, argv: [...LOCK, '--confirm', GOAL_HASH] },
  { id: 'plan-lock-unconfirmed', command: 'plan lock', kind: 'refusal', before: DRAFT, argv: LOCK },
  { id: 'plan-lock-no-until', command: 'plan lock', kind: 'refusal', before: DRAFT, argv: ['plan', 'lock', '--decides', 'owner', '--accepts', 'client', '--by', 'owner'] },
  { id: 'plan-lock-usage', command: 'plan lock', kind: 'usage', before: DRAFT, argv: ['plan', 'lock', '--until', 'someday'] },
  { id: 'plan-answer', command: 'plan answer', kind: 'success', before: RUN, argv: said('deploy', 'owner') },
  { id: 'plan-answer-goal', command: 'plan answer', kind: 'refusal', before: RUN, argv: ['plan', 'answer', 'goal', 'yes', '--by', 'owner'] },
  { id: 'plan-answer-agent', command: 'plan answer', kind: 'refusal', before: RUN, argv: said('deploy', 'agent') },
  { id: 'plan-answer-live', command: 'plan answer', kind: 'success', before: APPROVED, argv: LIVE('test -f a.txt') },
  { id: 'plan-answer-live-fails', command: 'plan answer', kind: 'refusal', before: APPROVED, argv: LIVE('exit 7') },
  { id: 'plan-answer-usage', command: 'plan answer', kind: 'usage', before: RUN, argv: ['plan', 'answer', 'live', 'yes', '--by', 'agent'] },
  { id: 'plan-may-deploy', command: 'plan may-deploy', kind: 'success', before: APPROVED, argv: ['plan', 'may-deploy', '--sha', BASE, '--onto', 'main'] },
  { id: 'plan-may-deploy-unanswered', command: 'plan may-deploy', kind: 'refusal', before: [...RUN, said('deploy', 'owner')], argv: ['plan', 'may-deploy', '--sha', BASE] },
  { id: 'plan-may-deploy-running', command: 'plan may-deploy', kind: 'refusal', before: APPROVED, argv: ['plan', 'may-deploy', '--sha', BASE, '--version-cmd', 'echo ' + BASE] },
  { id: 'plan-may-deploy-start', command: 'plan may-deploy', kind: 'success', before: APPROVED, argv: ['plan', 'may-deploy', '--sha', BASE, '--start'] },
  { id: 'plan-may-deploy-used', command: 'plan may-deploy', kind: 'refusal', before: [...APPROVED, ['plan', 'may-deploy', '--sha', BASE, '--start']], argv: ['plan', 'may-deploy', '--sha', BASE] },
  { id: 'plan-may-deploy-usage', command: 'plan may-deploy', kind: 'usage', before: APPROVED, argv: ['plan', 'may-deploy', '--sha', 'HEAD'] },
  { id: 'plan-next', command: 'plan next', kind: 'success', before: PLANNED, argv: ['plan', 'next'] },
  { id: 'plan-next-second', command: 'plan next', kind: 'success', before: [...PLANNED, gate('build')], argv: ['plan', 'next'] },
  { id: 'plan-next-blocked', command: 'plan next', kind: 'success', before: [...PLANNED, ['plan', 'block', 'build']], argv: ['plan', 'next'] },
  { id: 'plan-next-done', command: 'plan next', kind: 'success', before: [...REPO, TINY, gate('only')], argv: ['plan', 'next'] },
  { id: 'plan-next-closed', command: 'plan next', kind: 'success', before: CLOSED, argv: ['plan', 'next'] },
  { id: 'plan-next-parallel', command: 'plan next', kind: 'success', before: [...REPO, [...TINY, '--phase', 'other', '--classes', 'output', '--proof', 'true']], argv: ['plan', 'next'] },
  { id: 'plan-next-draft', command: 'plan next', kind: 'success', before: DRAFT, argv: ['plan', 'next'] },
  { id: 'plan-next-waiting', command: 'plan next', kind: 'success', before: RUN, argv: ['plan', 'next'] },
  { id: 'plan-next-no-plan', command: 'plan next', kind: 'refusal', before: REPO, argv: ['plan', 'next'] },
  { id: 'plan-next-two-plans', command: 'plan next', kind: 'refusal', before: [...PLANNED, 'cp ' + PLAN + ' .monows/plans/active/other.md'], argv: ['plan', 'next'] },
  { id: 'plan-next-usage', command: 'plan next', kind: 'usage', before: PLANNED, argv: ['plan', 'next', '--plan'] },
  { id: 'plan-status', command: 'plan status', kind: 'success', before: [...PLANNED, gate('build')], argv: ['plan', 'status'] },
  { id: 'plan-status-changes', command: 'plan status', kind: 'success', before: [...PLANNED, gate('build', 'REQUEST_CHANGES')], argv: ['plan', 'status', '--plan', 'demo'] },
  { id: 'plan-status-contract', command: 'plan status', kind: 'success', before: APPROVED, argv: ['plan', 'status'] },
  { id: 'plan-status-block-less', command: 'plan status', kind: 'refusal', before: BLOCK_LESS, argv: ['plan', 'status'] },
  { id: 'plan-status-malformed', command: 'plan status', kind: 'refusal', before: [...PLANNED, "sed 's/^lane: normal/lane: huge/' " + PLAN + ' >next && mv next ' + PLAN], argv: ['plan', 'status'] },
  { id: 'plan-status-usage', command: 'plan status', kind: 'usage', before: PLANNED, argv: ['plan', 'status', '--plan', 'Not A Slug'] },
  { id: 'plan-gate', command: 'plan gate', kind: 'success', before: PLANNED, argv: gate('build') },
  { id: 'plan-gate-order', command: 'plan gate', kind: 'refusal', before: PLANNED, argv: gate('ship') },
  { id: 'plan-gate-unknown-phase', command: 'plan gate', kind: 'refusal', before: PLANNED, argv: gate('nope') },
  { id: 'plan-gate-own-judge', command: 'plan gate', kind: 'refusal', before: PLANNED, argv: ['plan', 'gate', 'build', '--verdict', 'APPROVED', '--mode', 'full', '--judge', 'same-session', '--judge-model', 'opus'] },
  { id: 'plan-gate-usage', command: 'plan gate', kind: 'usage', before: PLANNED, argv: ['plan', 'gate', 'build'] },
  { id: 'plan-amend', command: 'plan amend', kind: 'success', before: [...PLANNED, gate('build')], argv: ['plan', 'amend', 'build', '--classes', 'output,unit', '--proof', 'test -s a.txt'] },
  { id: 'plan-amend-same', command: 'plan amend', kind: 'refusal', before: PLANNED, argv: ['plan', 'amend', 'build', '--classes', 'output,unit', '--proof', 'true'] },
  { id: 'plan-amend-usage', command: 'plan amend', kind: 'usage', before: PLANNED, argv: ['plan', 'amend', 'build'] },
  { id: 'plan-close', command: 'plan close', kind: 'success', before: [...REPO, TINY, gate('only')], argv: ['plan', 'close'] },
  { id: 'plan-close-open', command: 'plan close', kind: 'refusal', before: PLANNED, argv: ['plan', 'close'] },
  { id: 'plan-close-live', command: 'plan close', kind: 'success', before: [...APPROVED, LIVE('true')], argv: ['plan', 'close'] },
  { id: 'plan-close-unchecked', command: 'plan close', kind: 'refusal', before: APPROVED, argv: ['plan', 'close'] },
  { id: 'plan-close-usage', command: 'plan close', kind: 'usage', before: PLANNED, argv: ['plan', 'close', 'now'] },
  { id: 'plan-abandon', command: 'plan abandon', kind: 'success', before: PLANNED, argv: ['plan', 'abandon', '--reason', 'the owner dropped it'] },
  { id: 'plan-abandon-closed', command: 'plan abandon', kind: 'refusal', before: CLOSED, argv: ['plan', 'abandon', '--reason', 'late'] },
  { id: 'plan-abandon-usage', command: 'plan abandon', kind: 'usage', before: PLANNED, argv: ['plan', 'abandon'] },
  { id: 'plan-abandon-reason', command: 'plan abandon', kind: 'usage', before: PLANNED, argv: ['plan', 'abandon', '--reason', ' padded'] },
  { id: 'plan-block', command: 'plan block', kind: 'success', before: PLANNED, argv: ['plan', 'block', 'build'] },
  { id: 'plan-block-twice', command: 'plan block', kind: 'refusal', before: [...PLANNED, ['plan', 'block', 'build']], argv: ['plan', 'block', 'build'] },
  { id: 'plan-block-usage', command: 'plan block', kind: 'usage', before: PLANNED, argv: ['plan', 'block'] },
  { id: 'plan-unblock', command: 'plan unblock', kind: 'success', before: [...PLANNED, ['plan', 'block', 'build']], argv: ['plan', 'unblock', 'build'] },
  { id: 'plan-unblock-open', command: 'plan unblock', kind: 'refusal', before: PLANNED, argv: ['plan', 'unblock', 'build'] },
  { id: 'plan-unblock-usage', command: 'plan unblock', kind: 'usage', before: PLANNED, argv: ['plan', 'unblock'] },
  { id: 'plan-migrate', command: 'plan migrate', kind: 'success', before: BLOCK_LESS, argv: ['plan', 'migrate'] },
  { id: 'plan-migrate-twice', command: 'plan migrate', kind: 'refusal', before: PLANNED, argv: ['plan', 'migrate'] },
  { id: 'plan-migrate-usage', command: 'plan migrate', kind: 'usage', before: BLOCK_LESS, argv: ['plan', 'migrate', 'now'] },
  { id: 'plan-base', command: 'plan base', kind: 'success', before: NO_BASE, argv: ['plan', 'base'] },
  { id: 'plan-base-twice', command: 'plan base', kind: 'refusal', before: PLANNED, argv: ['plan', 'base'] },
  { id: 'plan-base-usage', command: 'plan base', kind: 'usage', before: PLANNED, argv: ['plan', 'base', 'now'] },
  { id: 'plan-log', command: 'plan log', kind: 'success', before: LOGGED, argv: ['plan', 'log', 'build/T1', 'done', 'the', 'work'] },
  { id: 'plan-log-no-section', command: 'plan log', kind: 'refusal', before: PLANNED, argv: ['plan', 'log', 'build', 'done', 'work'] },
  { id: 'plan-log-usage', command: 'plan log', kind: 'usage', before: LOGGED, argv: ['plan', 'log', 'build', 'finished', 'work'] },
  { id: 'plan-baseline', command: 'plan baseline', kind: 'success', before: LOGGED, argv: ['plan', 'baseline', '--', 'true', 'echo heard; exit 3'] },
  { id: 'plan-baseline-list', command: 'plan baseline', kind: 'success', before: REPO, argv: ['plan', 'baseline', '--list'] },
  { id: 'plan-baseline-ended', command: 'plan baseline', kind: 'refusal', before: [...CLOSED, "printf '\\n## Log\\n' >>" + PLAN], argv: ['plan', 'baseline', '--', 'true'] },
  { id: 'plan-baseline-usage', command: 'plan baseline', kind: 'usage', before: LOGGED, argv: ['plan', 'baseline', '--bogus'] },
  { id: 'plan-guard-staged', command: 'plan guard', kind: 'success', before: STAGED, argv: ['plan', 'guard', '--staged'] },
  { id: 'plan-guard-range', command: 'plan guard', kind: 'success', before: [...STAGED, 'git commit -q -m plan'], argv: ['plan', 'guard', '--range', 'HEAD~1..HEAD'] },
  { id: 'plan-guard-self-grant', command: 'plan guard', kind: 'refusal', before: [...STAGED, 'git commit -q -m plan', "sed 's/^lane: tiny/lane: normal/' " + PLAN + ' >next && mv next ' + PLAN + ' && git add -A'], argv: ['plan', 'guard', '--staged'] },
  { id: 'plan-guard-block-less', command: 'plan guard', kind: 'refusal', before: [...BLOCK_LESS, 'git add -A'], argv: ['plan', 'guard', '--staged'] },
  { id: 'plan-guard-changed-goal', command: 'plan guard', kind: 'refusal', before: [...LOCKED, "sed 's/a file/two files/' " + PLAN + ' >next && mv next ' + PLAN + ' && git add -A'], argv: ['plan', 'guard', '--staged'] },
  { id: 'plan-guard-failing-proof', command: 'plan guard', kind: 'refusal', before: [...REPO, 'git update-ref refs/remotes/origin/main HEAD', [...TINY, '--proof', 'exit 7'], gate('only'), 'git add -A'], argv: ['plan', 'guard', '--staged'] },
  { id: 'plan-guard-earlier-commit', command: 'plan guard', kind: 'success', before: forked('docs/x.md'), argv: ['plan', 'guard', '--staged'] },
  { id: 'plan-guard-earlier-risky-commit', command: 'plan guard', kind: 'refusal', before: forked('core/x.ts'), argv: ['plan', 'guard', '--staged'] },
  { id: 'plan-guard-trailer-prepare', command: 'plan guard', kind: 'success', before: [...STAGED, "printf 'feat: add a plan\\n' >msg"], argv: ['plan', 'guard', '--trailer', 'prepare', 'msg'] },
  { id: 'plan-guard-trailer-check', command: 'plan guard', kind: 'refusal', before: [...STAGED, "printf 'add a plan\\n' >msg"], argv: ['plan', 'guard', '--trailer', 'check', 'msg'] },
  { id: 'plan-guard-usage', command: 'plan guard', kind: 'usage', before: REPO, argv: ['plan', 'guard', '--bogus'] },
  { id: 'plan-merge', command: 'plan merge', kind: 'success', before: [...LOGGED, 'cp ' + PLAN + ' o && cp o a && cp o b && sed "s/^- first line/- first line\\n- ours/" o >a && sed "s/^kept/kept too/" o >b'], argv: ['plan', 'merge', 'o', 'a', 'b', PLAN] },
  { id: 'plan-merge-conflict', command: 'plan merge', kind: 'refusal', before: [...LOGGED, 'cp ' + PLAN + ' o && sed "s/^kept/ours/" o >a && sed "s/^kept/theirs/" o >b'], argv: ['plan', 'merge', 'o', 'a', 'b', PLAN] },
  { id: 'plan-merge-usage', command: 'plan merge', kind: 'usage', before: REPO, argv: ['plan', 'merge', 'o'] },

  { id: 'check-help', command: 'check', kind: 'success', argv: ['check', '--help'] },
  { id: 'check-none', command: 'check', kind: 'usage', argv: ['check'] },
  { id: 'check-unknown', command: 'check', kind: 'usage', argv: ['check', 'frobnicate'] },
  { id: 'check-risk', command: 'check risk', kind: 'success', before: BRANCHED, argv: ['check', 'risk', 'HEAD~1', 'HEAD'] },
  { id: 'check-risk-help', command: 'check risk', kind: 'success', argv: ['check', 'risk', '--help'] },
  { id: 'check-risk-unknown-ref', command: 'check risk', kind: 'refusal', before: REPO, argv: ['check', 'risk', 'nope', 'HEAD'] },
  { id: 'check-risk-usage', command: 'check risk', kind: 'usage', before: REPO, argv: ['check', 'risk', 'HEAD'] },
  { id: 'check-panel', command: 'check panel', kind: 'success', before: [...REPO, report('r1', 'one'), report('r2', 'two')], argv: [...PANEL, 'r1', 'r2'] },
  { id: 'check-panel-degraded', command: 'check panel', kind: 'success', before: [...REPO, report('r1', 'one')], argv: [...PANEL, 'r1', 'missing'] },
  { id: 'check-panel-usage', command: 'check panel', kind: 'usage', before: REPO, argv: ['check', 'panel', '--base', 'b'] },
  { id: 'check-proof', command: 'check proof', kind: 'success', before: REPO, argv: ['check', 'proof', '--', 'true', 'echo heard'] },
  { id: 'check-proof-fails', command: 'check proof', kind: 'refusal', before: REPO, argv: ['check', 'proof', '--', 'true', 'echo why; exit 7'] },
  { id: 'check-proof-usage', command: 'check proof', kind: 'usage', before: REPO, argv: ['check', 'proof', '-t', '5s', '--', 'true'] },
  { id: 'check-formal', command: 'check formal', kind: 'success', before: REPO, argv: ['check', 'formal', '--', 'echo', 'heard'] },
  { id: 'check-formal-expected', command: 'check formal', kind: 'success', before: REPO, argv: ['check', 'formal', '--expect', 'violation', '--violation-exit', '3', '--', 'sh', '-c', 'exit 3'] },
  { id: 'check-formal-violation', command: 'check formal', kind: 'refusal', before: REPO, argv: ['check', 'formal', '--violation-exit', '3', '--', 'sh', '-c', 'exit 3'] },
  { id: 'check-formal-timeout', command: 'check formal', kind: 'refusal', before: REPO, argv: ['check', 'formal', '-t', '0.2', '--', 'sleep', '5'] },
  { id: 'check-formal-missing', command: 'check formal', kind: 'refusal', before: REPO, argv: ['check', 'formal', '--', './no-such-checker'] },
  { id: 'check-formal-spec-error', command: 'check formal', kind: 'refusal', before: REPO, argv: ['check', 'formal', '--', 'sh', '-c', 'exit 3'] },
  { id: 'check-formal-usage', command: 'check formal', kind: 'usage', before: REPO, argv: ['check', 'formal', '--expect', 'violation', '--', 'true'] },
  { id: 'check-worktree', command: 'check worktree', kind: 'success', before: REPO, argv: ['check', 'worktree', 'HEAD'] },
  { id: 'check-worktree-unknown', command: 'check worktree', kind: 'refusal', before: REPO, argv: ['check', 'worktree', 'nope'] },
  { id: 'check-worktree-usage', command: 'check worktree', kind: 'usage', before: REPO, argv: ['check', 'worktree'] },
  { id: 'check-worktree-remove', command: 'check worktree', kind: 'success', before: [...REPO, 'git worktree add -q --detach ' + RO], argv: ['check', 'worktree', '--remove', RO] },
  { id: 'check-worktree-remove-plain', command: 'check worktree', kind: 'refusal', before: [...REPO, 'mkdir -p ' + RO + ' && echo kept >' + RO + '/file'], argv: ['check', 'worktree', '--remove', RO] },
  { id: 'check-worktree-remove-missing', command: 'check worktree', kind: 'refusal', before: REPO, argv: ['check', 'worktree', '--remove', RO] },
  { id: 'check-worktree-remove-layout', command: 'check worktree', kind: 'usage', before: [...REPO, 'git worktree add -q --detach ../tmp/mine'], argv: ['check', 'worktree', '--remove', '../tmp/mine'] },
  { id: 'check-worktree-remove-usage', command: 'check worktree', kind: 'usage', before: REPO, argv: ['check', 'worktree', '--remove'] },

  { id: 'git-help', command: 'git', kind: 'success', argv: ['git', '--help'] },
  { id: 'git-none', command: 'git', kind: 'usage', argv: ['git'] },
  { id: 'git-unknown', command: 'git', kind: 'usage', argv: ['git', 'frobnicate'] },
  { id: 'git-scan', command: 'git scan', kind: 'success', before: STAGED, argv: ['git', 'scan'] },
  { id: 'git-scan-hit', command: 'git scan', kind: 'refusal', before: [...REPO, "printf 'x\\nkey = " + SECRET + "\\n' >cfg.txt && touch .env && git add -A"], argv: ['git', 'scan'] },
  { id: 'git-scan-usage', command: 'git scan', kind: 'usage', argv: ['git', 'scan'], outside: true },
  { id: 'git-group', command: 'git group', kind: 'success', before: [...REPO, 'mkdir tests .claude && touch package.json README.md main.ts tests/x.ts .claude/s.json && git add -A'], argv: ['git', 'group'] },
  { id: 'git-group-usage', command: 'git group', kind: 'usage', argv: ['git', 'group'], outside: true },

  { id: 'pr-help', command: 'pr', kind: 'success', argv: ['pr', '--help'] },
  { id: 'pr-none', command: 'pr', kind: 'usage', argv: ['pr'] },
  { id: 'pr-unknown', command: 'pr', kind: 'usage', argv: ['pr', 'frobnicate'] },
  { id: 'pr-state', command: 'pr state', kind: 'success', before: REPO, argv: ['pr', 'state', '1', '2'] },
  { id: 'pr-state-error', command: 'pr state', kind: 'refusal', before: REPO, argv: ['pr', 'state', '1', '99'] },
  { id: 'pr-state-usage', command: 'pr state', kind: 'usage', before: REPO, argv: ['pr', 'state'] },
  { id: 'pr-may-merge-refused', command: 'pr may-merge', kind: 'refusal', before: REPO, argv: ['pr', 'may-merge', '99', '--plan', 'demo'] },
  { id: 'pr-may-merge-usage', command: 'pr may-merge', kind: 'usage', before: REPO, argv: ['pr', 'may-merge', '1'] },

  { id: 'runtime-help', command: 'runtime', kind: 'success', argv: ['runtime', '--help'] },
  { id: 'runtime-none', command: 'runtime', kind: 'usage', argv: ['runtime'] },
  { id: 'runtime-unknown', command: 'runtime', kind: 'usage', argv: ['runtime', 'frobnicate'] },
  { id: 'runtime-detect', command: 'runtime detect', kind: 'success', argv: ['runtime', 'detect', '--json'], rcOnly: true },
  { id: 'runtime-detect-usage', command: 'runtime detect', kind: 'usage', argv: ['runtime', 'detect', '--bogus'] },
  { id: 'runtime-detect-unknown-host', command: 'runtime detect', kind: 'usage', argv: ['runtime', 'detect'], env: { ZHRN_HOST: 'nope' } },
]

/** The cases a command cannot give, with the reason. A stale line fails too. */
const CANNOT: Record<string, string> = {
  'zstack-cli refusal': 'version and help cannot be refused; an unknown command is a usage error',
  'plan refusal': 'only its commands refuse',
  'check refusal': 'only its commands refuse',
  'git refusal': 'only its commands refuse',
  'pr refusal': 'only its commands refuse',
  'pr may-merge success': 'it needs a gated plan at the head of the pull request; scripts/ci/test-autonomous-run.sh --merge builds one',
  'runtime refusal': 'only its commands refuse',
  'check panel refusal': 'a bad report degrades the panel at exit 0; it never refuses',
  'git group refusal': 'it lists the staged files and judges nothing',
  'runtime detect refusal': 'nothing matched is exit 0; a forced unknown name is a usage error',
}

// ── Running ─────────────────────────────────────────────────────────────────

/** Nothing inherited but PATH: no GIT_*, ZHRN_* or agent-host variable reaches a case. */
function envOf(tmp: string, extra: Record<string, string> = {}): Record<string, string> {
  const who = { NAME: 't', EMAIL: 't@example.invalid', DATE: '2026-01-02T03:04:05Z' }
  return {
    PATH: FAKE_GH + ':' + (process.env.PATH ?? ''),
    HOME: join(tmp, 'home'),
    XDG_CONFIG_HOME: join(tmp, 'config'),
    TMPDIR: join(tmp, 'tmp'),
    LC_ALL: 'C',
    TZ: 'UTC',
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
    // A TMPDIR inside a checkout must not make that checkout the repository of an outside case.
    GIT_CEILING_DIRECTORIES: dirname(tmp),
    ...Object.fromEntries(Object.entries(who).flatMap(([k, v]) => [['GIT_AUTHOR_' + k, v], ['GIT_COMMITTER_' + k, v]])),
    ...extra,
  }
}

function run(cmd: string[], cwd: string, env: Record<string, string>): Promise<{ rc: number; out: string; err: string }> {
  return new Promise((done, fail) => {
    const child = spawn(cmd[0] as string, cmd.slice(1), { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] })
    const out: Buffer[] = []
    const err: Buffer[] = []
    child.stdout.on('data', (chunk: Buffer) => out.push(chunk))
    child.stderr.on('data', (chunk: Buffer) => err.push(chunk))
    child.on('error', fail)
    child.on('close', (code, signal) => done({ rc: code ?? (signal === null ? -1 : 128), out: Buffer.concat(out).toString(), err: Buffer.concat(err).toString() }))
  })
}

/** Sandbox paths, the time of the run and mkdtemp suffixes are the only parts replaced. */
function scrub(text: string, tmp: string, started: number): string {
  return text
    .replaceAll(tmp, '<TMP>')
    .replace(/verify-ro\.[A-Za-z0-9]{6}/g, 'verify-ro.<X>')
    .replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z/g, (at) => (Math.abs(Date.parse(at) - started) < 600_000 ? '<NOW>' : at))
}

function lines(text: string, tmp: string, started: number): string[] {
  const kept = scrub(text, tmp, started)
  return kept === '' ? [] : kept.split('\n')
}

/**
 * Every file under the sandbox, and every empty directory, by path from the repository. Left out: the home
 * directory (bun keeps its cache there), git's own files but the hooks, the config and the list
 * of worktrees, and the config's [core] section, which git writes per platform.
 */
function snapshot(tmp: string): Map<string, string> {
  const repo = join(tmp, 'repo')
  const found = new Map<string, string>()
  const walk = (dir: string): void => {
    const names = readdirSync(dir)
    if (names.length === 0) found.set(relative(repo, dir) + '/', '')
    for (const name of names) {
      const path = join(dir, name)
      const at = relative(repo, path)
      if (at === '../home' || (at.startsWith('.git/') && !/^\.git\/(config|hooks(\/.*)?|worktrees(\/[^/]+(\/gitdir)?)?)$/.test(at)) || at.endsWith('.sample')) continue
      const stat = lstatSync(path)
      if (stat.isDirectory()) walk(path)
      else {
        const text = stat.isFile() ? readFileSync(path, 'utf8') : '(not a regular file)'
        const mode = ((stat.mode & 0o100) === 0 ? '' : ' (executable)') + ((stat.mode & 0o200) === 0 ? ' (read-only)' : '')
        found.set(at + mode, at === '.git/config' ? text.replace(/^\[core\]\n(?:\t.*\n)*/m, '') : text)
      }
    }
  }
  walk(tmp)
  return found
}

function removeAll(dir: string): void {
  // zstack-cli check worktree leaves a tree without write permission.
  spawnSync('chmod', ['-R', 'u+w', dir], { stdio: 'ignore' })
  rmSync(dir, { recursive: true, force: true })
}

async function answer(c: Case, cli: string): Promise<Answer> {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'zstack-cli-commands-')))
  try {
    const repo = join(tmp, 'repo')
    for (const dir of [repo, join(tmp, 'home'), join(tmp, 'tmp')]) mkdirSync(dir)
    const zstackCli = (argv: string[]): string[] => [process.execPath, cli, ...argv]
    const started = Date.now()
    for (const step of c.before ?? []) {
      const r = await run(typeof step === 'string' ? ['sh', '-c', step] : zstackCli(step), repo, envOf(tmp))
      if (r.rc !== 0) throw new Error(c.id + ': step ' + JSON.stringify(step) + ' exited ' + r.rc + ': ' + r.err)
    }
    const was = snapshot(tmp)
    const r = await run(zstackCli(c.argv), c.outside === true ? tmp : repo, envOf(tmp, c.env))
    if (c.rcOnly === true) return { rc: r.rc, out: [], err: [] }
    const got: Answer = { rc: r.rc, out: lines(r.out, tmp, started), err: lines(r.err, tmp, started) }
    const now = snapshot(tmp)
    const wrote = [...new Set([...was.keys(), ...now.keys()])].filter((path) => was.get(path) !== now.get(path)).sort()
    if (wrote.length > 0) got.files = Object.fromEntries(wrote.map((path) => [scrub(path, tmp, started), now.has(path) ? lines(now.get(path) as string, tmp, started) : null]))
    return got
  } finally {
    removeAll(tmp)
  }
}

async function answers(cases: Case[], cli: string): Promise<Record<string, Answer>> {
  const got: Record<string, Answer> = {}
  const queue = [...cases]
  await Promise.all(
    Array.from({ length: PARALLEL }, async () => {
      for (let c = queue.shift(); c !== undefined; c = queue.shift()) got[c.id] = await answer(c, cli)
    }),
  )
  return Object.fromEntries(cases.map((c) => [c.id, got[c.id] as Answer]))
}

// ── Coverage ────────────────────────────────────────────────────────────────

/** Every command the help texts under dir offer or its source declares. */
async function commandsOf(dir: string): Promise<string[]> {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'zstack-cli-commands-')))
  const found = new Set(['zstack-cli'])
  const source = join(dir, 'cli', 'src')
  const text = (path: string): string => (existsSync(join(source, path)) ? readFileSync(join(source, path), 'utf8') : '')
  const help = async (argv: string[]): Promise<string> => (await run([process.execPath, join(source, 'cli.ts'), ...argv], tmp, envOf(tmp))).out
  try {
    const listed = (out: string): string[] => [...(out.split('\nSUBCOMMANDS\n')[1] ?? '').matchAll(/^ {2}([a-z][a-z-]*) /gm)].map((m) => m[1] as string)
    for (const name of listed(await help(['--help']))) found.add(name)
    for (const m of text('cli.ts').matchAll(/argv\[0\] === '([a-z][a-z-]*)'/g)) found.add(m[1] as string)
    for (const group of GROUPS.filter((name) => name !== 'plan')) for (const name of listed(await help([group, '--help']))) found.add(group + ' ' + name)
    // A declared command that no help lists.
    for (const m of text('commands.ts').matchAll(/Command\.make\(\s*'([a-z][a-z-]*)'/g)) if (![...found].some((name) => name.split(' ').at(-1) === m[1])) found.add(m[1] as string)
    // Rows above the exit codes: "  gate <phase> ...", "  next | status", "  block | unblock <phase>"; option rows start with a dash.
    for (const m of ((await help(['plan', '--help'])).split(/^exit/m)[0] as string).matchAll(/^ {2}([a-z][a-z-]*(?: \| [a-z][a-z-]*)*)(?= |$)/gm)) for (const name of (m[1] as string).split(' | ')) found.add('plan ' + name)
    for (const m of text('plan/index.ts').matchAll(/(?:command [!=]==|case) '([a-z][a-z-]*)'/g)) found.add('plan ' + m[1])
    for (const m of (/PLAN_VERBS = \[([^\]]*)\]/.exec(text('plan/types.ts'))?.[1] ?? '').matchAll(/'([a-z-]+)'/g)) found.add('plan ' + m[1])
  } finally {
    removeAll(tmp)
  }
  return [...found].sort()
}

function coverage(commands: string[], cases: Case[]): string[] {
  const problems: string[] = []
  const have = new Set(cases.map((c) => c.command + ' ' + c.kind))
  for (const command of commands) {
    for (const kind of ['success', 'refusal', 'usage'] as const) {
      const key = command + ' ' + kind
      if (!have.has(key) && CANNOT[key] === undefined) problems.push('zstack-cli ' + command + ': no recorded ' + kind + ' case')
      if (have.has(key) && CANNOT[key] !== undefined) problems.push(key + ': has a case, so its CANNOT line is stale')
    }
  }
  for (const c of cases) if (!commands.includes(c.command)) problems.push(c.id + ': zstack-cli ' + c.command + ' is not a command')
  if (new Set(cases.map((c) => c.id)).size !== cases.length) problems.push('two cases share an id')
  return problems
}

/** The exit code must fit the kind: a "success" that fails or a "refusal" that passes is a wrong case. */
function misfits(cases: Case[], got: Record<string, Answer>): string[] {
  return cases.flatMap((c) => {
    const rc = (got[c.id] as Answer).rc
    const ok = c.kind === 'success' ? rc === 0 : c.kind === 'usage' ? rc === 2 : rc !== 0
    return ok ? [] : [c.id + ': recorded as a ' + c.kind + ' but exits ' + rc]
  })
}

function compare(want: Record<string, Answer>, got: Record<string, Answer>): string[] {
  const problems: string[] = []
  for (const [id, now] of Object.entries(got)) {
    const old = want[id]
    if (old === undefined) {
      problems.push(id + ': no recorded answer; run with --record')
      continue
    }
    if (old.rc !== now.rc) problems.push(id + ': exit code ' + old.rc + ' became ' + now.rc)
    const parts = (a: Answer): Record<string, string[] | null> => ({ stdout: a.out, stderr: a.err, ...a.files })
    const [a, b] = [parts(old), parts(now)]
    for (const part of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (JSON.stringify(a[part]) === JSON.stringify(b[part])) continue
      const [x, y] = [a[part] ?? [], b[part] ?? []]
      const at = Array.from({ length: Math.max(x.length, y.length) }, (_, i) => i).find((i) => x[i] !== y[i]) ?? 0
      problems.push(id + ': ' + part + ' line ' + (at + 1) + '\n    was ' + JSON.stringify(x[at]) + '\n    now ' + JSON.stringify(y[at]))
    }
  }
  for (const id of Object.keys(want)) if (got[id] === undefined) problems.push(id + ': recorded, but no case produces it')
  return problems
}

const recorded = (): Record<string, Answer> => JSON.parse(readFileSync(EXPECTED, 'utf8')) as Record<string, Answer>

async function judge(dir: string, cases = CASES): Promise<string[]> {
  const got = await answers(cases, join(dir, 'cli', 'src', 'cli.ts'))
  return [...coverage(await commandsOf(dir), cases), ...misfits(cases, got), ...compare(recorded(), got)]
}

// ── Self-test ───────────────────────────────────────────────────────────────

/** Replaces text in every source file that holds it. The anchors are recorded output, so they move only with an answer. */
function plant(dir: string, from: string, to: string): void {
  let hits = 0
  for (const name of readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
    if (!name.endsWith('.ts')) continue
    const path = join(dir, name)
    const text = readFileSync(path, 'utf8')
    if (!text.includes(from)) continue
    hits += 1
    writeFileSync(path, text.replaceAll(from, () => to))
  }
  if (hits === 0) throw new Error('self-test: no source holds ' + JSON.stringify(from))
}

async function selfTest(): Promise<number> {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'zstack-cli-commands-self-')))
  const pick = (...ids: string[]): Case[] => CASES.filter((c) => ids.includes(c.id))
  let failed = 0
  const say = (ok: boolean, what: string): void => {
    console.log((ok ? 'PASS' : 'FAIL') + '  ' + what)
    if (!ok) failed += 1
  }
  const scratch = (name: string, change: (src: string) => void): string => {
    const dir = join(tmp, name)
    for (const part of ['src', 'docs', 'package.json']) cpSync(join(ROOT, 'cli', part), join(dir, 'cli', part), { recursive: true })
    symlinkSync(join(ROOT, 'cli', 'node_modules'), join(dir, 'cli', 'node_modules'))
    cpSync(join(ROOT, 'models.json'), join(dir, 'models.json'))
    change(join(dir, 'cli', 'src'))
    return dir
  }
  /** The problems of the picked cases alone; the unpicked ones count as recorded but absent. */
  const changed = async (dir: string, cases: Case[]): Promise<string[]> => compare(Object.fromEntries(cases.map((c) => [c.id, recorded()[c.id] as Answer])), await answers(cases, join(dir, 'cli', 'src', 'cli.ts')))
  try {
    const some = pick('plan-unknown', 'plan-close-open', 'git-scan-hit', 'top-help')
    const same = await changed(scratch('same', () => {}), some)
    say(same.length === 0, 'accepted: an unchanged copy gives the recorded answers' + (same.length === 0 ? '' : ': ' + same.join('; ')))

    const message = await changed(scratch('message', (src) => plant(src, 'has no current APPROVED v line', 'has no fresh APPROVED v line')), some)
    say(message.length === 1 && message[0]?.startsWith('plan-close-open: stderr line 1') === true, 'refused: a changed message: ' + (message[0] ?? 'nothing').split('\n')[0])

    const code = scratch('code', (src) => {
      cpSync(join(src, 'cli.ts'), join(src, 'cli-real.ts'))
      writeFileSync(join(src, 'cli.ts'), "process.on('exit', (code) => { if (code === 1) process.exitCode = 4 })\nimport('./cli-real')\n")
    })
    const codes = await changed(code, some)
    say(codes.length === 2 && codes.every((p) => p.endsWith('exit code 1 became 4')), 'refused: a changed exit code: ' + (codes.join('; ') || 'nothing'))

    const file = await changed(scratch('file', (src) => plant(src, '(zstack-cli plan base)', '(zstack-cli base)')), pick('plan-base'))
    say(file.length === 1 && file[0]?.startsWith('plan-base: ' + PLAN) === true, 'refused: changed bytes in a written file: ' + (file[0] ?? 'nothing').split('\n')[0])

    const hook = await changed(scratch('hook', (src) => plant(src, 'then refuse; fi', 'then exit 0; fi')), pick('install'))
    say(hook.some((p) => p.startsWith('install: .git/hooks/pre-commit (executable) line ')), 'refused: a changed hook body: ' + (hook.find((p) => p.includes('.git/hooks/')) ?? 'nothing').split('\n')[0])

    const more = await commandsOf(scratch('command', (src) => plant(src, '\n  migrate\n', '\n  migrate\n  frobnicate\n')))
    const uncovered = coverage(more, CASES)
    say(uncovered.length === 3 && uncovered[0] === 'zstack-cli plan frobnicate: no recorded success case', 'refused: a new command without a case: ' + (uncovered[0] ?? 'nothing'))
    const dropped = coverage(await commandsOf(ROOT), CASES.filter((c) => c.id !== 'pr-state-error'))
    say(dropped.length === 1 && dropped[0] === 'zstack-cli pr state: no recorded refusal case', 'refused: a removed case: ' + (dropped[0] ?? 'nothing'))
  } finally {
    removeAll(tmp)
  }
  return failed === 0 ? 0 : 1
}

// ── Main ────────────────────────────────────────────────────────────────────

async function main(args: string[]): Promise<number> {
  chmodSync(join(FAKE_GH, 'gh'), 0o755)
  if (args.length === 1 && args[0] === '--self-test') return selfTest()
  if (args.length === 1 && args[0] === '--record') {
    const got = await answers(CASES, join(ROOT, 'cli', 'src', 'cli.ts'))
    writeFileSync(EXPECTED, JSON.stringify(got, null, 1) + '\n')
    const wrong = [...coverage(await commandsOf(ROOT), CASES), ...misfits(CASES, got)]
    for (const p of wrong) console.log('FAIL  ' + p)
    console.log('recorded ' + CASES.length + ' answers')
    return wrong.length === 0 ? 0 : 1
  }
  const dir = args.length === 0 ? ROOT : args.length === 2 && args[0] === '--src' ? resolve(args[1] as string) : null
  if (dir === null) {
    console.error('usage: bun tests/replay/commands.ts [--src <dir> | --self-test | --record]')
    return 2
  }
  const problems = await judge(dir)
  for (const p of problems) console.log('FAIL  ' + p)
  console.log((await commandsOf(dir)).length + ' commands, ' + CASES.length + ' cases: ' + problems.length + ' problems')
  return problems.length === 0 ? 0 : 1
}

const began = Date.now()
let rc = await main(process.argv.slice(2))
const seconds = (Date.now() - began) / 1000
console.log('time: ' + seconds.toFixed(1) + 's (budget ' + BUDGET_S + 's)')
if (seconds > BUDGET_S) {
  console.log('FAIL  over the time budget')
  rc = 1
}
process.exit(rc)
