import { describe, expect, test } from 'bun:test'
import { mkdtempSync, readFileSync, realpathSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as formal from '../../../src/check/formal'
import { parseBlock, proofSetHash } from '../../../src/plan/block'
import * as guardModule from '../../../src/plan/guard'
import { PLAN_HELP } from '../../../src/plan/index'
import { migrate } from '../../../src/plan/migrate'
import {
  BUILTIN_JUDGES,
  checkBlock,
  checkOldShape,
  defaultGuardDeps,
  exemptGlobs,
  judgeModelAllowed,
  judgesAtBase,
  proofIsTrivial,
  raiseLane,
  reviewGlobs,
  runGuard,
  type JudgeRange,
  type RuleEnv,
} from '../../../src/plan/guard'
import { POLICY_FILE, wrapperExpects, type PolicyDomain } from '../../../src/plan/policy'
import { GlobError } from '../../../src/paths'
import { PROOF_CLASSES, type Block, type Lane, type PlanContext, type ProofClass } from '../../../src/plan/types'

const SHA = 'a'.repeat(40)
const SHA2 = 'b'.repeat(40)
const PATH = '.monows/plans/active/demo.md'

function hash(classes: string, ...proofs: string[]): string {
  return proofSetHash({ classes: classes.split(',') as ProofClass[], proofs })
}
const H = hash('output,unit', 'bun test')
const H3 = hash('output,unit,integration', 'bun test')

/** A block from its lines below the marker; throws when the grammar refuses it. */
function block(...lines: string[]): Block {
  const parsed = parseBlock(['---', 'zhrn-plan: 1', ...lines, '---', ''].join('\n'))
  if (!parsed.ok) throw new Error(parsed.field + ': ' + parsed.rule)
  return parsed.block
}

const HEAD = ['lane: normal', 'base: ' + SHA + ' rc=0', 'phase: build', 'phase: ship', 'after: ship build']
const P = ['p: build 1 output,unit\tbun test', 'p: ship 1 output,unit\tbun test']
const V_OK = 'v: build 1 APPROVED gate same-session claude-opus-5-5 ' + SHA + ' ' + H
const V_SHIP = 'v: ship 1 APPROVED gate same-session claude-opus-5-5 ' + SHA + ' ' + H

interface Probe {
  env: RuleEnv
  ran: string[]
}

function probe(over: Partial<RuleEnv> & { rc?: number; output?: string; raise?: Lane } = {}): Probe {
  const ran: string[] = []
  const range: JudgeRange = { lower: SHA2, upper: SHA, allow: ['fable', 'opus'], inRange: (sha) => sha === SHA }
  const env: RuleEnv = {
    path: PATH,
    effectiveLane: (declared) => over.raise ?? declared,
    judgeRange: () => range,
    runProof: (command) => {
      ran.push(command)
      return { code: over.rc ?? 0, output: over.output ?? '' }
    },
    known: new Set(),
    activeCopy: false,
    say: () => {},
    ...over,
  }
  return { env, ran }
}

function rules(old: Block | null, next: Block, p: Probe = probe(), text = ''): string[] {
  return checkBlock(old, next, p.env, text).map((r) => r.field + ': ' + r.rule)
}

describe('checkBlock: what a verb could have produced', () => {
  const base = block(...HEAD, ...P)

  test('a new plan with a proof set per phase is accepted', () => {
    expect(rules(null, base)).toEqual([])
  })

  test('an old v line edited in place is refused by (phase, seq) byte equality', () => {
    const old = block(...HEAD, ...P, 'v: build 1 REQUEST_CHANGES gate same-session claude-opus-5-5 ' + SHA + ' ' + H)
    const out = rules(old, block(...HEAD, ...P, V_OK))
    expect(out[0]).toContain('demo v build 1: line changed or removed')
  })

  test('an old v line removed is refused', () => {
    const out = rules(block(...HEAD, ...P, V_OK), base)
    expect(out).toEqual(['demo v build 1: line changed or removed; committed lines are append-only'])
  })

  test('lane changes only through new', () => {
    const out = rules(base, block('lane: tiny', ...HEAD.slice(1), ...P))
    expect(out[0]).toContain('demo lane: changed from normal to tiny')
  })

  test('base changes only through new or a logged base write', () => {
    const out = rules(base, block(HEAD[0]!, 'base: ' + SHA2 + ' rc=0', ...HEAD.slice(2), ...P))
    expect(out[0]).toContain('demo base: changed')
  })

  test('the guard refuses a truncated SHA-256 verdict even on a normal lane', () => {
    const wide = HEAD.map((line) => line.replace(SHA, 'a'.repeat(64)))
    const before = block(...wide, ...P)
    expect(rules(before, block(...wide, ...P, V_OK))[0]).toContain('must match the plan base object format')
    expect(rules(before, block(...wide, ...P, V_OK.replace(SHA, 'a'.repeat(64))))).toEqual([])
  })

  test('base may be added from none only as baseFromLog plus its decision line', () => {
    const withoutBase = [HEAD[0]!, ...HEAD.slice(2)]
    const old = block(...withoutBase, ...P)
    const next = block(HEAD[0]!, 'base: ' + SHA2 + ' rc=1', ...HEAD.slice(2), ...P)
    const baseline = '- 2026-12-08T05:31:00Z — build — decision — baseline: ' + SHA2 + ' proof rc=1'
    const decision = '- 2026-12-08T10:00:00Z — plan — decision — base: none → ' + SHA2 + ' rc=1 from 1 Log baseline line(s) (zhrn plan base)'
    const text = ['# demo', '', '## Log', baseline, decision, '', '## Validation', ''].join('\n')
    expect(rules(old, next, probe(), text)).toEqual([])
    expect(rules(old, next, probe(), text.replace(decision + '\n', ''))).toEqual(['demo base: changed; only new writes base'])
    const outsideLog = ['# demo', decision, '', '## Log', baseline, '', '## Validation', ''].join('\n')
    expect(rules(old, next, probe(), outsideLog)).toEqual(['demo base: changed; only new writes base'])
    const wrong = block(HEAD[0]!, 'base: ' + SHA + ' rc=1', ...HEAD.slice(2), ...P)
    expect(rules(old, wrong, probe(), text)).toEqual(['demo base: changed; only new writes base'])
  })

  test('the base decision line: trailing whitespace is free; a garbled dash, another place or a second ## Log is not', () => {
    const old = block(HEAD[0]!, ...HEAD.slice(2), ...P)
    const next = block(HEAD[0]!, 'base: ' + SHA2 + ' rc=1', ...HEAD.slice(2), ...P)
    const baseline = '- 2026-12-08T05:31:00Z — build — decision — baseline: ' + SHA2 + ' proof rc=1'
    const decision = '- 2026-12-08T10:00:00Z — plan — decision — base: none → ' + SHA2 + ' rc=1 from 1 Log baseline line(s) (zhrn plan base)'
    const refusal = ['demo base: changed; only new writes base']
    const answer = (...lines: string[]): string[] => rules(old, next, probe(), ['# demo', '', '## Log', baseline, ...lines, '', '## Validation', ''].join('\n'))
    expect(answer(decision)).toEqual([])
    expect(answer(decision + ' \t')).toEqual([])
    expect(answer(decision + ' ', '  continued')).toEqual([])
    expect(answer(decision.replaceAll('—', '\xe2\x80\x94'))).toEqual(refusal)
    expect(answer(decision.replace('— plan —', '— plan/ —'))).toEqual(refusal)
    expect(answer(decision.replace('— decision —', '— note —'))).toEqual(refusal)
    expect(answer(decision + ' more')).toEqual(refusal)
    for (const line of [decision + '\r- more', '- note\r' + decision]) expect(answer(line), JSON.stringify(line)).toEqual(refusal)
    expect(answer('', '## Log', decision)).toEqual(refusal)
  })

  test('phase lines change only through new', () => {
    const out = rules(base, block(...HEAD, 'phase: extra', ...P, 'p: extra 1 output\tbun test'))
    expect(out[0]).toContain('demo phases: phase or after lines changed')
  })

  test('after lines change only through new', () => {
    const out = rules(base, block(...HEAD.slice(0, 4), ...P))
    expect(out[0]).toContain('demo phases: phase or after lines changed')
  })

  test('a proof set edited in place is refused; amend appends the next seq', () => {
    const edited = rules(base, block(...HEAD, 'p: build 1 output,unit\ttrue', P[1]!))
    expect(edited[0]).toContain('demo p build 1: line changed or removed; proof sets change only through amend')
    expect(rules(base, block(...HEAD, ...P, 'p: build 2 output,unit\tbun test tests/unit'))).toEqual([])
  })

  test('a phase without a proof set is refused (C4)', () => {
    expect(rules(null, block(...HEAD, P[0]!))).toEqual(['demo p ship: the phase declares no proof set'])
  })

  test('seqs run 1..n without a gap', () => {
    const out = rules(base, block(...HEAD, ...P, 'v: build 2 REQUEST_CHANGES gate same-session m ' + SHA + ' ' + H))
    expect(out).toEqual(['demo v build seq: seqs must run 1..n without a gap, found 2'])
  })

  test('a new APPROVED line re-runs that phase proofs and passes when they pass (C6)', () => {
    const p = probe()
    expect(rules(base, block(...HEAD, ...P, V_OK), p)).toEqual([])
    expect(p.ran).toEqual(['bun test'])
  })

  test('a new APPROVED line is refused when a proof fails', () => {
    const p = probe({ rc: 1, output: 'boom' })
    expect(rules(base, block(...HEAD, ...P, V_OK), p)).toEqual(['demo v build 1: proof exited 1: bun test (boom)'])
  })

  test('APPROVE_WITH_REQUESTS re-runs proofs; REQUEST_CHANGES never does', () => {
    const p = probe()
    rules(base, block(...HEAD, ...P, 'v: build 1 APPROVE_WITH_REQUESTS gate same-session m ' + SHA + ' ' + H), p)
    expect(p.ran).toEqual(['bun test'])
    const q = probe({ rc: 1 })
    expect(rules(base, block(...HEAD, ...P, 'v: build 1 REQUEST_CHANGES gate same-session m ' + SHA + ' ' + H), q)).toEqual([])
    expect(q.ran).toEqual([])
  })

  test('a v line already committed is not re-run', () => {
    const old = block(...HEAD, ...P, V_OK)
    const p = probe({ rc: 1 })
    expect(rules(old, block(...HEAD, ...P, V_OK, 'v: build 2 BLOCKED - - - - -'), p)).toEqual([])
    expect(p.ran).toEqual([])
  })

  test('a proof hash that names no proof set of the phase is refused', () => {
    const out = rules(base, block(...HEAD, ...P, 'v: build 1 APPROVED gate same-session m ' + SHA + ' 000000000000'))
    expect(out[0]).toContain('demo v build 1: proof hash 000000000000 names no proof set of phase build')
  })

  test('a gate needs base', () => {
    const noBase = [HEAD[0]!, ...HEAD.slice(2)]
    const out = rules(block(...noBase, ...P), block(...noBase, ...P, V_OK))
    expect(out[0]).toContain('demo base: a gate needs base')
  })

  test('after: an approvable line waits for the phases it names', () => {
    const out = rules(base, block(...HEAD, ...P, V_SHIP))
    expect(out[0]).toContain('demo v ship 1: after: phase build is not done')
    expect(rules(base, block(...HEAD, ...P, V_OK, V_SHIP))).toEqual([])
  })

  test('R7: a proof that cannot fail is refused and not run', () => {
    const lines = [...HEAD, 'p: build 1 output,unit\ttrue && echo ok', P[1]!]
    const p = probe()
    const out = rules(block(...lines), block(...lines, 'v: build 1 APPROVED gate same-session m ' + SHA + ' ' + hash('output,unit', 'true && echo ok')), p)
    expect(out[0]).toContain('proof cannot fail')
    expect(p.ran).toEqual([])
    expect(proofIsTrivial('echo x | grep -q y')).toBe(false)
    expect(proofIsTrivial(': ; exit 0')).toBe(true)
  })

  test('R7: a cargo test proof that passes 0 tests is refused', () => {
    const lines = [...HEAD, 'p: build 1 output,unit\tcargo test', P[1]!]
    const line = 'v: build 1 APPROVED gate same-session m ' + SHA + ' ' + hash('output,unit', 'cargo test')
    const zero = probe({ output: 'test result: ok. 0 passed; 0 failed' })
    expect(rules(block(...lines), block(...lines, line), zero)[0]).toContain('cargo test proof passed 0 tests')
    const three = probe({ output: 'test result: ok. 3 passed; 0 failed' })
    expect(rules(block(...lines), block(...lines, line), three)).toEqual([])
  })

  test('R4: the lane proof classes must all be declared', () => {
    const lines = [...HEAD, 'p: build 1 output\tbun test', P[1]!]
    const out = rules(block(...lines), block(...lines, 'v: build 1 APPROVED gate same-session m ' + SHA + ' ' + hash('output', 'bun test')))
    expect(out[0]).toContain('R4: lane normal requires proof classes output,unit; missing unit')
  })

  test('BLOCKED and UNBLOCKED lines need no judge and run nothing', () => {
    const p = probe({ rc: 1 })
    expect(rules(base, block(...HEAD, ...P, 'v: build 1 BLOCKED - - - - -', 'v: build 2 UNBLOCKED - - - - -'), p)).toEqual([])
    expect(p.ran).toEqual([])
  })
})

describe('checkBlock: lane and judge rules', () => {
  const HR = ['lane: high-risk', ...HEAD.slice(1)]
  const P3 = ['p: build 1 output,unit,integration\tbun test', 'p: ship 1 output,unit,integration\tbun test']
  const hr = block(...HR, ...P3)
  const v = (rest: string): string => 'v: build 1 ' + rest

  test('R3: high-risk refuses a same-session judge', () => {
    const out = rules(hr, block(...HR, ...P3, v('APPROVED gate same-session claude-opus-5-5 ' + SHA + ' ' + H3)))
    expect(out[0]).toContain('R3: the lane is high-risk')
  })

  test('H3: mode full refuses a same-session judge on any lane', () => {
    const base = block(...HEAD, ...P)
    const out = rules(base, block(...HEAD, ...P, v('APPROVED full same-session claude-opus-5-5 ' + SHA + ' ' + H)))
    expect(out[0]).toContain('H3: mode full needs an independent judge')
  })

  test('R6: an always-review path raises a normal plan to high-risk', () => {
    expect(raiseLane('normal', ['cli/package.json'], reviewGlobs([]))).toBe('high-risk')
    expect(raiseLane('normal', ['scripts/ci/x.sh'], reviewGlobs(['- Always-review paths: scripts/ci/**, .github/**']))).toBe('high-risk')
    expect(raiseLane('normal', ['docs/a.md'], reviewGlobs([]))).toBe('normal')
    expect(raiseLane('tiny', null, reviewGlobs([]))).toBe('high-risk')
    const base = block(...HEAD, ...P)
    const out = rules(base, block(...HEAD, ...P, V_OK), probe({ raise: 'high-risk' }))
    expect(out[0]).toContain('R3: the lane is high-risk')
  })

  // This repo's AGENTS.md lists (8d3ae1d2): High-risk holds the old Always-review list.
  const REPO_AGENTS = [
    '- Always-review paths: scripts/install-git-hooks.sh, scripts/ci/**, .github/**, cli/src/installer/**, cli/package.json, cli/bun.lock, skills/stages/check/**, models.json, agents/**',
    '- High-risk paths: scripts/install-git-hooks.sh, scripts/ci/**, .github/**, cli/src/installer/**, cli/package.json, cli/bun.lock',
    '- Review-exempt paths: cli/package.json, cli/bun.lock, .github/dependabot.yml',
  ].join('\n')
  const lane = (paths: string[], base: string, head = base): Lane =>
    raiseLane('normal', paths, reviewGlobs([base, head]), exemptGlobs([base, head]))

  test('R6: with a High-risk line, only High-risk paths raise the lane; Always-review alone does not', () => {
    expect(lane(['skills/stages/check/references/check-risk.md'], REPO_AGENTS)).toBe('normal')
    expect(lane(['models.json'], REPO_AGENTS)).toBe('normal')
    expect(lane(['agents/worker.md'], REPO_AGENTS)).toBe('normal')
    expect(lane(['scripts/ci/x.sh'], REPO_AGENTS)).toBe('high-risk')
  })

  test('R6: a libc-dependent lane glob throws GlobError (runGuard maps a throw to exit 3; test-guards.sh pins that rc 3 blocks the commit)', () => {
    const globs = reviewGlobs(['- High-risk paths: scripts/[=a=]/**'])
    expect(() => raiseLane('normal', ['docs/a.md'], globs)).toThrow(GlobError)
    expect(() => raiseLane('normal', ['docs/a.md'], globs)).toThrow(/looks like an \[=c=\] equivalence class/)
  })

  test('R6: with no High-risk line, Always-review raises the lane (fallback)', () => {
    const agents = '- Always-review paths: models.json, skills/stages/check/**'
    expect(lane(['models.json'], agents)).toBe('high-risk')
    expect(lane(['skills/stages/check/references/check-risk.md'], agents)).toBe('high-risk')
    expect(lane(['docs/a.md'], agents)).toBe('normal')
    // The fallback is per text: base without High-risk, head with it, unions both.
    expect(lane(['models.json'], agents, REPO_AGENTS)).toBe('high-risk')
  })

  test('R6: a Review-exempt path never raises the lane, even over a built-in glob', () => {
    expect(lane(['cli/package.json'], REPO_AGENTS)).toBe('normal')
    expect(lane(['cli/bun.lock'], REPO_AGENTS)).toBe('normal')
    expect(lane(['cli/package.json', 'cli/bun.lock'], REPO_AGENTS)).toBe('normal')
    expect(raiseLane('tiny', ['cli/package.json'], reviewGlobs([REPO_AGENTS]), exemptGlobs([REPO_AGENTS]))).toBe('tiny')
    expect(lane(['cli/package.json', 'scripts/ci/x.sh'], REPO_AGENTS)).toBe('high-risk')
    // Exemption does not reach an unlisted manifest the built-ins catch.
    expect(lane(['web/package.json'], REPO_AGENTS)).toBe('high-risk')
    // Fail closed stays: no resolved range is high-risk whatever is exempt.
    expect(raiseLane('normal', null, reviewGlobs([REPO_AGENTS]), exemptGlobs([REPO_AGENTS]))).toBe('high-risk')
  })

  test('R6: AGENTS.md is never exempt, so a head that adds a Review-exempt line still goes high-risk', () => {
    const head = REPO_AGENTS + '\n- Review-exempt paths: scripts/ci/**, AGENTS.md'
    expect(lane(['AGENTS.md'], REPO_AGENTS, head)).toBe('high-risk')
    expect(lane(['AGENTS.md', 'scripts/ci/x.sh'], REPO_AGENTS, head)).toBe('high-risk')
    expect(lane(['AGENTS.md'], '- Review-exempt paths: *')).toBe('high-risk')
  })

  test('R8: an allowlisted independent judge on a sha in range is accepted', () => {
    const p = probe()
    expect(rules(hr, block(...HR, ...P3, v('APPROVED full independent claude-fable-5-2 ' + SHA + ' ' + H3)), p)).toEqual([])
    expect(p.ran).toEqual(['bun test'])
  })

  test('R8: a judge model outside models.json is refused', () => {
    const out = rules(hr, block(...HR, ...P3, v('REQUEST_CHANGES full independent gpt-9 ' + SHA + ' ' + H3)))
    expect(out[0]).toContain('R8: judge model gpt-9 is not a judge in models.json: fable opus')
    expect(judgeModelAllowed('claude-opus-5-5', ['opus'])).toBe(true)
    expect(judgeModelAllowed('claude-opus-x', ['opus'])).toBe(false)
    expect(judgeModelAllowed('opusx', ['opus'])).toBe(false)
  })

  test('R8: a judged sha outside the range is refused', () => {
    const out = rules(hr, block(...HR, ...P3, v('APPROVED full independent opus ' + SHA2 + ' ' + H3)))
    expect(out[0]).toContain('R8: judged sha bbbbbbbbbbbb is not in the range')
  })

  test('R8: an unresolved range or an empty allowlist fails closed', () => {
    const next = block(...HR, ...P3, v('APPROVED full independent opus ' + SHA + ' ' + H3))
    expect(rules(hr, next, probe({ judgeRange: () => 'no judge range resolves for HEAD..index' }))[0]).toContain('(failed closed)')
    const empty: JudgeRange = { lower: SHA2, upper: SHA, allow: [], inRange: () => true }
    expect(rules(hr, next, probe({ judgeRange: () => empty }))[0]).toContain('lists no judges (failed closed)')
  })

  test('R8: with no models.json at the base the built-in judges apply; one at the base replaces them', () => {
    const root = JSON.parse(readFileSync(join(import.meta.dir, '../../../../models.json'), 'utf8')) as { judges: string[] }
    expect([...BUILTIN_JUDGES]).toEqual(root.judges)
    expect(BUILTIN_JUDGES).toContain('opus')
    expect(judgesAtBase(null, true)).toEqual(root.judges)
    expect(judgesAtBase('{"judges":["sonnet"],"judgeProfiles":{"capable":{"tier":"default"}}}', false)).toEqual(['sonnet'])
    expect(judgesAtBase('{"tiers":{}}', false)).toEqual([])
    expect(judgesAtBase('not json', false)).toEqual([])
  })

  test('R8: a models.json that cannot be read at the base (not provably absent) fails closed, never the built-in judges', () => {
    expect(judgesAtBase(null, false)).toEqual([])
  })

  test('R8: a models.json that lists no judges names the edit to make, never git fetch origin', () => {
    const next = block(...HR, ...P3, v('APPROVED full independent opus ' + SHA + ' ' + H3))
    const empty: JudgeRange = { lower: SHA2, upper: SHA, allow: [], inRange: () => true }
    const out = checkBlock(hr, next, probe({ judgeRange: () => empty }).env, '')
    expect(out[0]?.next).toBe('add "judges": ["' + BUILTIN_JUDGES.join('", "') + '"] (the built-in judges, or your own) to models.json and merge it to the default branch')
    expect(out[0]?.next).not.toContain('git fetch')
  })

  test('R8: a normal-lane mode-gate line needs no judge identity check', () => {
    const base = block(...HEAD, ...P)
    const p = probe({ judgeRange: () => 'unresolved' })
    expect(rules(base, block(...HEAD, ...P, 'v: build 1 APPROVED gate independent gpt-9 ' + SHA2 + ' ' + H), p)).toEqual([])
  })
})

describe('checkBlock: done, stale and close', () => {
  const done = [...HEAD, ...P, V_OK, V_SHIP]
  const close = 'close: ' + SHA

  test('close is accepted when every phase has a current approvable line; normal lane allows same-session (C2)', () => {
    expect(rules(block(...done), block(...done, close))).toEqual([])
  })

  test('close with a phase that has no v line is refused (C1)', () => {
    const lines = [...HEAD, ...P, V_OK]
    const out = rules(block(...lines), block(...lines, close))
    expect(out).toEqual(['demo close: phase ship has no v line; close needs a current APPROVED line for every phase'])
  })

  test('close over only REQUEST_CHANGES is refused (C8)', () => {
    const lines = [...HEAD, ...P, V_OK, 'v: ship 1 REQUEST_CHANGES gate same-session m ' + SHA + ' ' + H]
    expect(rules(block(...lines), block(...lines, close))[0]).toContain('phase ship ends on REQUEST_CHANGES')
  })

  test('an APPROVED line is stale once the proof set is amended, so the phase is not done', () => {
    const lines = [...done, 'p: build 2 output,unit\tbun test tests/unit']
    expect(rules(block(...lines), block(...lines, close))[0]).toContain('phase build was approved on a proof set that has since been amended (stale)')
  })

  test('a later REQUEST_CHANGES outranks an earlier APPROVED by seq', () => {
    const lines = [...done, 'v: build 2 REQUEST_CHANGES gate same-session m ' + SHA + ' ' + H]
    expect(rules(block(...lines), block(...lines, close))[0]).toContain('phase build ends on REQUEST_CHANGES')
  })

  test('high-risk close needs mode full and an independent judge on every last line', () => {
    const HR = ['lane: high-risk', ...HEAD.slice(1)]
    const P3 = ['p: build 1 output,unit,integration\tbun test', 'p: ship 1 output,unit,integration\tbun test']
    const gate = [...HR, ...P3, 'v: build 1 APPROVED gate independent opus ' + SHA + ' ' + H3, 'v: ship 1 APPROVED full independent opus ' + SHA + ' ' + H3]
    expect(rules(block(...gate), block(...gate, close))).toEqual(['demo close: lane high-risk: the last line of phase build must be mode full with an independent judge'])
    const full = [...HR, ...P3, 'v: build 1 APPROVED full independent opus ' + SHA + ' ' + H3, 'v: ship 1 APPROVED full independent opus ' + SHA + ' ' + H3]
    expect(rules(block(...full), block(...full, close))).toEqual([])
  })

  test('normal close refuses a bounded last line; tiny accepts it', () => {
    const bounded = (lane: string): string[] => [
      'lane: ' + lane, ...HEAD.slice(1), ...P,
      'v: build 1 APPROVED bounded same-session m ' + SHA + ' ' + H,
      'v: ship 1 APPROVED bounded same-session m ' + SHA + ' ' + H,
    ]
    expect(rules(block(...bounded('normal')), block(...bounded('normal'), close))[0]).toContain('lane normal: the last line of phase build must be mode gate or full')
    expect(rules(block(...bounded('tiny')), block(...bounded('tiny'), close))).toEqual([])
  })

  test('nothing follows close', () => {
    const closed = [...done, close]
    const parsedOld = block(...closed)
    const reopened = block(...done, 'v: build 2 BLOCKED - - - - -', close)
    expect(rules(parsedOld, reopened)).toEqual(['demo close: the plan is closed; no line may follow close'])
  })

  test('a plan under completed/ needs a close line, and a copy beside active/ is refused (C3)', () => {
    const path = '.monows/plans/completed/demo.md'
    expect(rules(block(...done), block(...done), probe({ path }))).toEqual(['demo close: a plan under completed/ needs a close or abandon line'])
    const copy = rules(block(...done, close), block(...done, close), probe({ path, activeCopy: true }))
    expect(copy[0]).toContain('demo path: the plan exists under active/ and completed/')
    expect(rules(block(...done, close), block(...done, close), probe({ path }))).toEqual([])
  })

  const abandon = 'abandon: ' + SHA + '\towner dropped it'

  test('abandon is accepted whatever the phases are: open, BLOCKED, stale or done, and runs no proof', () => {
    const open = [...HEAD, ...P]
    const blocked = [...open, 'v: build 1 BLOCKED - - - - -']
    const stale = [...done, 'p: build 2 output,unit\tbun test tests/unit']
    for (const lines of [open, blocked, stale, done]) {
      const p = probe({ rc: 1, raise: 'high-risk' })
      expect(rules(block(...lines), block(...lines, abandon), p)).toEqual([])
      expect(p.ran).toEqual([])
    }
  })

  test('abandon does not excuse the other lines of the same diff', () => {
    const lines = [...HEAD, ...P]
    expect(rules(block(...lines), block(...lines, V_OK, abandon), probe({ rc: 1 }))[0]).toContain('demo v build 1: ')
    expect(rules(block(...lines, V_OK), block(...lines, abandon))).toEqual(['demo v build 1: line changed or removed; committed lines are append-only'])
  })

  test('nothing follows abandon, and a committed abandon line never changes, goes or turns into close', () => {
    const ended = block(...done, abandon)
    const follow = 'demo abandon: the plan is abandoned; no line may follow abandon'
    const gone = 'demo abandon: line changed or removed; committed lines are append-only'
    expect(rules(ended, block(...done, 'v: build 2 BLOCKED - - - - -', abandon))).toEqual([follow])
    expect(rules(ended, block(...done))).toEqual([gone])
    for (const line of [abandon + ' twice', abandon.replace(SHA, SHA2), close]) expect(rules(ended, block(...done, line))).toEqual([gone, follow])
    expect(rules(block(...done, close), block(...done, abandon))).toEqual([
      'demo close: line changed or removed; committed lines are append-only',
      'demo close: the plan is closed; no line may follow close',
    ])
  })

  test('abandon: the commit id matches the plan base object format', () => {
    const lines = [...HEAD, ...P]
    const wide = 'abandon: ' + 'a'.repeat(64) + '\towner dropped it'
    expect(rules(block(...lines), block(...lines, wide))).toEqual(['demo abandon: commit id must match the plan base object format'])
  })

  test('an abandoned plan may sit under completed/, but not beside a copy in active/', () => {
    const path = '.monows/plans/completed/demo.md'
    const ended = block(...HEAD, ...P, abandon)
    expect(rules(ended, ended, probe({ path }))).toEqual([])
    expect(rules(ended, ended, probe({ path, activeCopy: true }))[0]).toContain('demo path: the plan exists under active/ and completed/')
  })

  test('after: waits for the phase to be done, not for any approvable line ever (finding 3)', () => {
    const rc = 'v: build 2 REQUEST_CHANGES gate same-session m ' + SHA + ' ' + H
    const old = block(...HEAD, ...P, V_OK, rc)
    expect(rules(old, block(...HEAD, ...P, V_OK, rc, V_SHIP))[0]).toContain('demo v ship 1: after: phase build is not done')
    const amended = [...HEAD, ...P, V_OK, 'p: build 2 output,unit\tbun test tests/unit']
    expect(rules(block(...amended), block(...amended, V_SHIP))[0]).toContain('demo v ship 1: after: phase build is not done')
  })

  test('a new approvable line must cite the current proof set, not a superseded one (finding 5)', () => {
    const amended = [...HEAD, ...P, 'p: build 2 output,unit\ttest -f never.txt']
    const p = probe()
    const out = rules(block(...amended), block(...amended, V_OK), p)
    expect(out).toEqual(['demo v build 1: proof hash ' + H + ' names proof set build 1, superseded by build 2; an approvable line judges the current set'])
    expect(p.ran).toEqual([])
    const rc = 'v: build 1 REQUEST_CHANGES gate same-session m ' + SHA + ' ' + H
    expect(rules(block(...amended), block(...amended, rc))).toEqual([])
  })

  test('a line a merge parent already holds is old: not re-judged, not re-run', () => {
    const p = probe({ rc: 1, known: new Set([V_OK]) })
    expect(rules(block(...HEAD, ...P), block(...HEAD, ...P, V_OK), p)).toEqual([])
    expect(p.ran).toEqual([])
  })

})

// ── Old shape (R12) ─────────────────────────────────────────────────────────

function oldPlan(lane: string, validation: string[], log: string[] = []): string {
  return ['---', 'status: active', 'lane: ' + lane, '---', '# demo', '', '## Log', ...log, '', '## Validation', '', ...validation, ''].join('\n')
}
const ENTRY = '- 2026-01-01T00:00:00Z — phase `build` — verdict: APPROVED — mode: gate\n  - `bun test` — rc=0\n  - proof_classes: output, unit\n  - judge: same-session'

function oldRules(before: string, after: string, p: Probe = probe()): string[] {
  return checkOldShape(before, after, p.env).map((r) => r.field + ': ' + r.rule)
}

describe('checkOldShape: an unmigrated five-section plan is still guarded', () => {
  test('a new approvable entry re-runs its proof commands', () => {
    const p = probe()
    expect(oldRules(oldPlan('normal', []), oldPlan('normal', [ENTRY]), p)).toEqual([])
    expect(p.ran).toEqual(['bun test'])
    expect(oldRules(oldPlan('normal', []), oldPlan('normal', [ENTRY]), probe({ rc: 2 }))).toEqual(['demo Validation build: proof exited 2: bun test'])
  })

  test('an untouched entry is not re-run', () => {
    const p = probe({ rc: 1 })
    expect(oldRules(oldPlan('normal', [ENTRY]), oldPlan('normal', [ENTRY]), p)).toEqual([])
    expect(p.ran).toEqual([])
  })

  test('Validation is append-only: a rewritten verdict is refused', () => {
    const changes = ENTRY.replace('APPROVED', 'REQUEST_CHANGES')
    const out = oldRules(oldPlan('normal', [changes]), oldPlan('normal', [ENTRY]))
    expect(out[0]).toContain('demo Validation: entry removed or rewritten (append-only)')
  })

  test('Log blocked and decision entries are append-only; other Log entries are free', () => {
    const log = ['- 2026-01-01T00:00:00Z — build — decision — keep the reader', '- 2026-01-01T00:00:01Z — build — start — phase build started']
    expect(oldRules(oldPlan('normal', [], log), oldPlan('normal', [], [log[0]!]))).toEqual([])
    const out = oldRules(oldPlan('normal', [], log), oldPlan('normal', [], [log[1]!]))
    expect(out[0]).toContain('demo Log: blocked or decision entry removed or rewritten')
  })

  test('an approvable entry without proof commands is refused', () => {
    const bare = '- 2026-01-01 — phase `build` — verdict: APPROVED — mode: gate'
    expect(oldRules(oldPlan('normal', []), oldPlan('normal', [bare]))[0]).toContain('R2: verdict APPROVED cites no proof commands')
  })

  test('R3: high-risk refuses a same-session judge', () => {
    expect(oldRules(oldPlan('high-risk', []), oldPlan('high-risk', [ENTRY]))[0]).toContain('R3: the lane is high-risk')
  })

  test('H3: mode full refuses a same-session judge', () => {
    const out = oldRules(oldPlan('normal', []), oldPlan('normal', [ENTRY.replace('mode: gate', 'mode: full')]))
    expect(out[0]).toContain('H3: mode full needs an independent judge')
  })

  test('R4: the lane proof classes must all be declared', () => {
    const out = oldRules(oldPlan('normal', []), oldPlan('normal', [ENTRY.replace('output, unit', 'output')]))
    expect(out[0]).toContain('R4: lane normal requires proof classes output,unit; missing unit')
  })

  test('only a line feed ends a line of an entry, and the last proof_classes: on a line counts', () => {
    const classes = '  - proof_classes: output, unit'
    const guarded = (line: string, p?: Probe): string[] => oldRules(oldPlan('normal', []), oldPlan('normal', [ENTRY.replace(classes, line)]), p)
    for (const end of ['\r', '\u2028', '\u2029']) {
      const [missing, ...more] = guarded('  - x' + end + classes)
      expect(missing, JSON.stringify(end)).toContain('R4: lane normal requires proof classes output,unit; missing output,unit')
      expect(more).toEqual([])
      const p = probe()
      expect(guarded(classes + end + '  - `bun evil`', p)).toEqual([])
      expect(p.ran, JSON.stringify(end)).toEqual(['bun test'])
    }
    expect(guarded(classes + ' proof_classes: output')[0]).toContain('missing unit')
    expect(guarded('  - proof_classes: output proof_classes: output, unit\r')).toEqual([])
  })

  test('R8: a high-risk entry must carry judge, judge_model and judged_sha', () => {
    const independent = ENTRY.replace('same-session', 'independent').replace('output, unit', 'output, unit, integration')
    const out = oldRules(oldPlan('high-risk', []), oldPlan('high-risk', [independent]))
    expect(out[0]).toContain('R8: no judge_model: sub-bullet; no judged_sha: sub-bullet')
    const named = independent + '\n  - judge_model: claude-opus-5-5\n  - judged_sha: ' + SHA
    expect(oldRules(oldPlan('high-risk', []), oldPlan('high-risk', [named]))).toEqual([])
    const upper = 'c'.repeat(64)
    const range: JudgeRange = { lower: 'b'.repeat(64), upper, allow: ['opus'], inRange: (sha) => sha === upper }
    const check = (id: string) => oldRules(oldPlan('high-risk', []), oldPlan('high-risk', [named.replace(SHA, id)]), probe({ judgeRange: () => range }))
    expect(check(upper)).toEqual([])
    expect(check('a'.repeat(64))[0]).toContain('is not in the range')
  })

  test('R8: an old-shape high-risk entry checks the model family and judged_sha range', () => {
    const independent = ENTRY.replace('same-session', 'independent').replace('output, unit', 'output, unit, integration') + '\n  - judge_model: claude-opus-5-5\n  - judged_sha: ' + SHA
    const range: JudgeRange = { lower: SHA2, upper: SHA, allow: ['opus'], inRange: (sha) => sha === SHA }
    const badModel = independent.replace('judge_model: claude-opus-5-5', 'judge_model: claude-sonnet-5-5')
    expect(oldRules(oldPlan('high-risk', []), oldPlan('high-risk', [badModel]), probe({ judgeRange: () => range }))[0]).toContain('R8: judge model claude-sonnet-5-5 is not a judge in models.json: opus')
    const stale = independent.replace('judged_sha: ' + SHA, 'judged_sha: ' + SHA2)
    expect(oldRules(oldPlan('high-risk', []), oldPlan('high-risk', [stale]), probe({ judgeRange: () => range }))[0]).toContain('R8: judged sha ' + SHA2.slice(0, 12) + ' is not in the range')
  })
})

// ── runGuard against real throwaway repositories ────────────────────────────

interface Repo {
  dir: string
  env: Record<string, string | undefined>
  git(...args: string[]): string
  guard(...args: string[]): Promise<{ code: number; err: string; out: string }>
  /** The git commands one guard run spawns. */
  spawns(...args: string[]): Promise<string[]>
  plan(text: string, path?: string): void
}

/** A throwaway repository; origin/master sits at the first commit unless origin is false. */
function repo(origin = true): Repo {
  const dir = mkdtempSync(join(tmpdir(), 'zhrn-guard-'))
  const env: Record<string, string | undefined> = { PATH: process.env['PATH'], HOME: dir, GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com' }
  const git = (...args: string[]): string => {
    const result = Bun.spawnSync(['git', ...args], { cwd: dir, env, stdout: 'pipe', stderr: 'pipe' })
    if (result.exitCode !== 0) throw new Error('git ' + args.join(' ') + ': ' + result.stderr.toString())
    return result.stdout.toString().trim()
  }
  git('init', '-q', '-b', 'master')
  writeFileSync(join(dir, 'README.md'), 'x\n')
  git('add', '.')
  git('commit', '-q', '-m', 'chore: init')
  if (origin) git('update-ref', 'refs/remotes/origin/master', 'HEAD')
  return {
    dir,
    env,
    git,
    plan(text, path = PATH) {
      mkdirSync(join(dir, path, '..'), { recursive: true })
      writeFileSync(join(dir, path), text)
      git('add', path)
    },
    async guard(...args) {
      let err = ''
      let out = ''
      const ctx: PlanContext = { cwd: dir, env, stdout: (t) => { out += t }, stderr: (t) => { err += t } }
      return { code: await runGuard(args, ctx), err, out }
    },
    async spawns(...args) {
      const ctx: PlanContext = { cwd: dir, env, stdout: () => {}, stderr: () => {} }
      const deps = defaultGuardDeps(ctx)
      const seen: string[] = []
      const code = await runGuard(args, ctx, { ...deps, git: (a, input) => (seen.push(a.slice(0, 2).join(' ')), deps.git(a, input)) })
      if (code !== 0) throw new Error('guard exited ' + code)
      return seen
    },
  }
}

/** An old-shape high-risk plan that migrate accepts: one phase, a baseline, an APPROVED and a REQUEST_CHANGES entry. */
function migrateBody(base: string): string {
  return [
    '---', 'status: active', 'lane: high-risk', '---', '# demo', '',
    '## Phases', '- phase_slug: `build`', '  - phase check: `test -f README.md`', '',
    '## Log', '- 2026-01-01T00:00:00Z — build — baseline: ' + base + ' rc=0', '',
    '## Validation', '',
    '- 2026-01-01T00:00:00Z — phase `build` — verdict: APPROVED — mode: gate',
    '  - `test -f README.md` — rc=0', '  - proof_classes: output, unit, integration', '  - judge: independent', '  - judge_model: opus', '  - judged_sha: ' + base,
    '- 2026-01-02T00:00:00Z — phase `build` — verdict: REQUEST_CHANGES — mode: full', '  - judge: independent', '  - judge_model: opus', '  - judged_sha: ' + base, '',
  ].join('\n')
}

function planText(...lines: string[]): string {
  return ['---', 'zhrn-plan: 1', ...lines, '---', '# demo', ''].join('\n')
}

describe('a superseded approvable line: inert when only added sets supersede it, stale when a committed one does', () => {
  const A = 'p: build 1 output,unit\ttest -f nope'
  const B = 'p: build 2 output,unit\tbun test'
  const HA = hash('output,unit', 'test -f nope')
  const SHIP = 'p: ship 1 output,unit\tbun test'
  const v = (seq: number, h: string, rest = 'APPROVED gate same-session m'): string => 'v: build ' + seq + ' ' + rest + ' ' + SHA + ' ' + h
  const stale = 'demo v build 1: proof hash ' + HA + ' names proof set build 1, superseded by build 2; an approvable line judges the current set'
  const repeats = (seq: number, of: number): string => 'demo p build ' + seq + ': proof set build ' + seq + ' repeats build ' + of + ', which a committed approvable line names; a new set must differ from every approved one'

  test('a plan born with p1, v1, p2, v2 is accepted and only the current set is re-executed', () => {
    const p = probe()
    expect(rules(null, block(...HEAD, A, SHIP, v(1, HA), B, v(2, H)), p)).toEqual([])
    expect(p.ran).toEqual(['bun test'])
  })

  test('the inert line is not judged at all: a lane raised to high-risk does not refuse its same-session judge', () => {
    const p = probe({ raise: 'high-risk' })
    const next = block(...HEAD, A, SHIP, v(1, HA), 'p: build 2 output,unit,integration\tbun test', v(2, H3, 'APPROVED full independent opus'))
    expect(rules(null, next, p)).toEqual([])
    expect(p.ran).toEqual(['bun test'])
  })

  test('a line superseded by a committed set is stale on arrival, wherever the file puts it', () => {
    const old = block(...HEAD, A, SHIP, B)
    const p = probe()
    expect(rules(old, block(...HEAD, A, SHIP, B, v(1, HA)), p)).toEqual([stale])
    expect(rules(old, block(...HEAD, A, SHIP, v(1, HA), B), p)).toEqual([stale])
    expect(rules(block(...HEAD, A, SHIP), block(...HEAD, A, SHIP, v(1, HA), B), probe({ known: new Set([B]) }))).toEqual([stale])
    expect(p.ran).toEqual([])
  })

  test('file position decides nothing: superseded only by added sets, the line is inert in any order', () => {
    const p = probe()
    expect(rules(null, block(...HEAD, A, SHIP, B, v(1, HA)), p)).toEqual([])
    expect(rules(null, block(...HEAD, v(1, HA), A, SHIP, B), p)).toEqual([])
    expect(rules(block(...HEAD, A, SHIP), block(...HEAD, A, SHIP, B, v(1, HA)), p)).toEqual([])
    expect(p.ran).toEqual([])
  })

  test('a new proof set that repeats an approved earlier one is refused, so an inert or stale approval is never revived', () => {
    const p = probe()
    const one = [...HEAD, A, SHIP, v(1, HA), B]
    expect(rules(null, block(...one), p)).toEqual([])
    const two = [...one, 'p: build 3 output,unit\ttest -f nope']
    expect(rules(block(...one), block(...two), p)).toEqual([repeats(3, 1)])
    expect(p.ran).toEqual([])
    // All in one diff the approval is on the current set again: live, so it is judged and its proofs are re-run.
    expect(rules(null, block(...two), p)).toEqual([])
    expect(p.ran).toEqual(['test -f nope'])
    // Approved set 1, set 2, set 1 again, each its own commit: the last is refused.
    const approved = [...HEAD, A, SHIP, v(1, HA)]
    expect(rules(block(...approved, B), block(...approved, B, 'p: build 3 output,unit\ttest -f nope'))).toEqual([repeats(3, 1)])
    // Classes are part of the hash, another phase is another namespace, and a committed repeat is not judged again.
    expect(rules(block(...one), block(...one, 'p: build 3 output,unit,integration\ttest -f nope'))).toEqual([])
    expect(rules(block(...one), block(...one, 'p: ship 2 output,unit\ttest -f nope'))).toEqual([])
    expect(rules(block(...two), block(...two, 'p: build 4 output,unit\ttest -f other'))).toEqual([])
  })

  test('an amend back to a set no approvable line names is accepted, and its new approval is judged and re-executed', () => {
    const rc = v(1, H, 'REQUEST_CHANGES gate same-session m')
    const back = [...HEAD, A, SHIP, B, rc, 'p: build 3 output,unit\ttest -f nope']
    const p = probe()
    expect(rules(block(...HEAD, A, SHIP, B, rc), block(...back), p)).toEqual([])
    expect(rules(block(...back), block(...back, v(2, HA)), p)).toEqual([])
    expect(p.ran).toEqual(['test -f nope'])
    // The amend back and its approval in one commit (the test-plan-guard.sh fixture): the added approval is live, not a reason to refuse.
    expect(rules(block(...HEAD, A, SHIP, B, rc), block(...back, v(2, HA)), p)).toEqual([])
    expect(p.ran).toEqual(['test -f nope', 'test -f nope'])
    // Once approved, the same hash cannot come back a third time.
    const again = [...back, v(2, HA), 'p: build 4 output,unit\tbun test']
    expect(rules(block(...again), block(...again, 'p: build 5 output,unit\ttest -f nope'))).toEqual([repeats(5, 1)])
  })

  test('an inert line never makes its phase done: a dependent after: gate and close are refused', () => {
    const born = [...HEAD, A, SHIP, v(1, HA), B]
    const p = probe()
    expect(rules(null, block(...born, V_SHIP), p)).toEqual(['demo v ship 1: after: phase build is not done (its last v line must be approvable on its current proof set)'])
    expect(p.ran).toEqual([])
    expect(rules(null, block(...born, 'close: ' + SHA))[0]).toContain('phase build was approved on a proof set that has since been amended (stale)')
  })

  test('the set a line names is the highest-seq one with its hash, and a repeat names its lowest twin: file order decides neither', () => {
    const A3 = 'p: build 3 output,unit\ttest -f nope'
    const P4 = 'p: build 4 output,unit\ttest -f four'
    const p = probe()
    // Set 3 was current until this diff added set 4: the line is inert, wherever the file puts set 1.
    const natural = rules(block(...HEAD, A, SHIP, B, A3), block(...HEAD, A, SHIP, B, A3, v(1, HA), P4), p)
    const swapped = rules(block(...HEAD, A3, SHIP, B, A), block(...HEAD, A3, SHIP, B, A, v(1, HA), P4), p)
    expect(natural).toEqual([])
    expect(swapped).toEqual(natural)
    expect(p.ran).toEqual([])
    const P5 = 'p: build 5 output,unit\ttest -f nope'
    expect(rules(block(...HEAD, A, SHIP, v(1, HA), B, A3, P4), block(...HEAD, A, SHIP, v(1, HA), B, A3, P4, P5))).toEqual([repeats(5, 1)])
    expect(rules(block(...HEAD, A3, SHIP, v(1, HA), B, A, P4), block(...HEAD, A3, SHIP, v(1, HA), B, A, P4, P5))).toEqual([repeats(5, 1)])
  })

  test('a merge keeps every p and v line of every parent: dropping one is refused like dropping a committed line', () => {
    const x = [...HEAD, A, SHIP, v(1, HA), B]
    const first = [...HEAD, A, SHIP]
    const droppedSet = 'demo p build 2: line of a merge parent changed or removed; proof sets change only through amend, which appends'
    const droppedLine = 'demo v build 1: line of a merge parent changed or removed; committed lines are append-only'
    const sides = (): Probe => probe({ known: new Set(x), parents: [new Set(x)] })
    // The superseding set dropped: the inert approval would be current again, unjudged.
    const p = sides()
    expect(rules(block(...first), block(...HEAD, A, SHIP, v(1, HA)), p)).toEqual([droppedSet])
    expect(p.ran).toEqual([])
    expect(rules(block(...first), block(...HEAD, A, SHIP, B), sides())).toEqual([droppedLine])
    expect(rules(block(...first), block(...first), sides())).toEqual([droppedLine, droppedSet])
    expect(rules(block(...first), block(...x), sides())).toEqual([])
    // Octopus: each parent's lines are kept, and a line two sides hold is reported once.
    const S2 = 'p: ship 2 output,unit\tbun test --x'
    const y = [...HEAD, A, SHIP, S2]
    const octopus = (): Probe => probe({ known: new Set([...x, ...y]), parents: [new Set(x), new Set(y)] })
    expect(rules(block(...first), block(...x, S2), octopus())).toEqual([])
    expect(rules(block(...first), block(...x), octopus())).toEqual(['demo p ship 2: line of a merge parent changed or removed; proof sets change only through amend, which appends'])
    expect(rules(block(...x), block(...HEAD, A, SHIP, v(1, HA)), probe({ known: new Set(x), parents: [new Set(x)] }))).toEqual(['demo p build 2: line changed or removed; proof sets change only through amend, which appends'])
  })

  test('a merge of an ended plan stays ended; when both parents ended it, one end line is enough', () => {
    const open = [...HEAD, A, SHIP]
    const close = 'close: ' + SHA
    const abandon = 'abandon: ' + SHA + '\towner dropped it'
    const parent = (line: string): Probe => probe({ known: new Set([...open, line]), parents: [new Set([...open, line])] })
    for (const [kind, line] of [['close', close], ['abandon', abandon]] as const) {
      expect(rules(block(...open), block(...open), parent(line))).toEqual(['demo ' + kind + ': end line of a merge parent removed; an ended plan stays ended'])
      expect(rules(block(...open), block(...open, line), parent(line))).toEqual([])
    }
    expect(rules(block(...open, close), block(...open, close), parent(abandon))).toEqual([])
    expect(rules(block(...open, abandon), block(...open, abandon), parent(close))).toEqual([])
    // Not the other way round: HEAD's line is committed, so taking the other parent's in its place is refused.
    expect(rules(block(...open, close), block(...open, abandon), parent(abandon))).toEqual(['demo close: line changed or removed; committed lines are append-only'])
    // HEAD's own end line dropped is reported once, as a committed line.
    expect(rules(block(...open, abandon), block(...open), parent(abandon))).toEqual(['demo abandon: line changed or removed; committed lines are append-only'])
  })

  test('a merged repeat is refused only where the approval could count: the repeat is the current set and the approval the last v line', () => {
    const A3 = 'p: build 3 output,unit\ttest -f nope'
    const P4 = 'p: build 4 output,unit\ttest -f four'
    const RC = v(2, H, 'REQUEST_CHANGES gate same-session m')
    const merge = (first: string[], other: string[], next: string[]): string[] => rules(block(...first), block(...next), probe({ known: new Set(other), parents: [new Set(other)] }))
    // y amended back to set 1's proofs and on to set 4: set 3 is not current, and never will be.
    const x = [...HEAD, A, SHIP, v(1, HA)]
    const y = [...HEAD, A, SHIP, B, A3, P4]
    expect(merge(x, y, [...HEAD, A, SHIP, v(1, HA), B, A3, P4])).toEqual([])
    expect(merge(y, x, [...HEAD, A, SHIP, v(1, HA), B, A3, P4])).toEqual([])
    expect(merge(x, [...HEAD, A, SHIP, B, A3], [...HEAD, A, SHIP, v(1, HA), B, A3])).toEqual([repeats(3, 1)])
    // A later REQUEST_CHANGES is the last v line, and stays it: the approval under it never counts again.
    const xr = [...HEAD, A, SHIP, v(1, HA), B, RC]
    const yr = [...HEAD, A, SHIP, B, A3]
    expect(merge(xr, yr, [...HEAD, A, SHIP, v(1, HA), B, RC, A3])).toEqual([])
    expect(merge(yr, xr, [...HEAD, A, SHIP, v(1, HA), B, RC, A3])).toEqual([])
    // The same on a plain diff, and for a BLOCKED or UNBLOCKED last line: the phase is not done, so nothing opens.
    const BL = 'v: build 2 BLOCKED - - - - -'
    const UB = 'v: build 3 UNBLOCKED - - - - -'
    for (const [tail, ends] of [[[RC], 'REQUEST_CHANGES'], [[BL], 'BLOCKED'], [[BL, UB], 'UNBLOCKED']] as const) {
      const before = [...HEAD, A, SHIP, v(1, HA), B, ...tail]
      expect(rules(block(...before), block(...before, A3))).toEqual([])
      const p = probe()
      expect(rules(block(...before, A3), block(...before, A3, V_SHIP), p)).toEqual(['demo v ship 1: after: phase build is not done (its last v line must be approvable on its current proof set)'])
      expect(p.ran).toEqual([])
      expect(rules(block(...before, A3), block(...before, A3, 'close: ' + SHA))[0]).toBe('demo close: phase build ends on ' + ends + '; close needs a current APPROVED line for every phase')
    }
  })

  test('a merge may not bring a repeated set together with an approval from a side that lacks it', () => {
    const A3 = 'p: build 3 output,unit\ttest -f nope'
    const S2 = 'p: ship 2 output,unit\tbun test --x'
    const c0 = [...HEAD, A, SHIP, B]
    // x holds the approval (inert there: committed together with set 2), y amends back to set 1's proofs.
    const x = [...HEAD, A, SHIP, v(1, HA), B]
    const y = [...HEAD, A, SHIP, B, A3]
    const merged = [...HEAD, A, SHIP, v(1, HA), B, A3]
    for (const [first, other] of [[x, y], [y, x]] as const) {
      const p = probe({ known: new Set(other) })
      expect(rules(block(...first), block(...merged), p)).toEqual([repeats(3, 1)])
      expect(p.ran).toEqual([])
      const q = probe({ known: new Set(other), parents: [new Set(other)] })
      expect(rules(block(...first), block(...merged), q)).toEqual([repeats(3, 1)])
    }
    // Octopus: the first parent holds neither line. Each parent is its own side; their union would hide the gap.
    const octopus = probe({ known: new Set([...x, ...y]), parents: [new Set(x), new Set(y)] })
    expect(rules(block(...c0), block(...merged), octopus)).toEqual([repeats(3, 1)])
    // Hand-built sides: the parent brings only the approval, or only the repeat.
    expect(rules(block(...y), block(...merged), probe({ known: new Set([v(1, HA)]) }))).toEqual([repeats(3, 1)])
    expect(rules(block(...x), block(...merged), probe({ known: new Set([A3]) }))).toEqual([repeats(3, 1)])
    // One side holds the repeat and the approval judged on it, the other neither: accepted, and nothing is re-run.
    const judged = [...HEAD, A, SHIP, B, A3, v(1, HA)]
    const plain = [...HEAD, A, SHIP, B, S2]
    const both = [...HEAD, A, SHIP, B, A3, v(1, HA), S2]
    for (const [first, other] of [[judged, plain], [plain, judged]] as const) {
      const p = probe({ known: new Set(other), parents: [new Set(other)] })
      expect(rules(block(...first), block(...both), p)).toEqual([])
      expect(p.ran).toEqual([])
    }
  })
})

describe('runGuard', () => {
  const OKP = ['p: build 1 output,unit\ttest -f README.md', 'p: ship 1 output,unit\ttest -f README.md']
  const HOK = hash('output,unit', 'test -f README.md')

  test('the restore next works for a newly added plan that was never committed', async () => {
    const r = repo()
    r.plan('---\nzhrn-plan: 1\nlane: huge\n---\n# demo\n')
    const g = await r.guard('--staged')
    expect(g.code).toBe(1)
    const next = g.err.slice(g.err.indexOf('; next: ') + 8).trim()
    expect(next.startsWith('git ')).toBe(true)
    const sh = Bun.spawnSync(['sh', '-c', next], { cwd: r.dir, env: r.env, stdout: 'pipe', stderr: 'pipe' })
    expect(sh.exitCode).toBe(0)
    expect(r.git('status', '--porcelain')).toBe('')
    expect((await r.guard('--staged')).code).toBe(0)
  })

  test('nothing staged under .monows/plans exits 0', async () => {
    expect((await repo().guard()).code).toBe(0)
  })

  test('--staged accepts a verb-made gate, runs its proof, and refuses a hand edit of the committed line', async () => {
    const r = repo()
    r.plan(planText(...HEAD, ...OKP))
    expect((await r.guard('--staged')).code).toBe(0)
    r.git('commit', '-q', '-m', 'docs(plan): new')
    const head = r.git('rev-parse', 'HEAD')
    const line = 'v: build 1 REQUEST_CHANGES gate same-session m ' + head + ' ' + HOK
    r.plan(planText(...HEAD, ...OKP, line))
    expect((await r.guard()).code).toBe(0)
    r.git('commit', '-q', '-m', 'docs(plan): gate')
    r.plan(planText(...HEAD, ...OKP, line.replace('REQUEST_CHANGES', 'APPROVED')))
    const edited = await r.guard('--staged')
    expect(edited.code).toBe(1)
    expect(edited.err).toMatch(/^refused: demo v build 1: line changed or removed; committed lines are append-only; next: git stash push -u -- \.monows\/plans\/active\/demo\.md\n$/)
    r.plan(planText(...HEAD, ...OKP, line, 'v: build 2 APPROVED gate same-session m ' + head + ' ' + HOK))
    const gated = await r.guard('--staged')
    expect(gated.code).toBe(0)
    expect(gated.out).toContain('re-executing proof [v build 2]: test -f README.md')
  })

  test('--range --no-proofs passes a failing proof that plain --range refuses, and says it was not re-executed', async () => {
    const r = repo()
    const bad = ['p: build 1 output,unit\ttest -f nope', 'p: ship 1 output,unit\ttest -f nope']
    r.plan(planText(...HEAD, ...bad))
    r.git('commit', '-q', '-m', 'docs(plan): new')
    const head = r.git('rev-parse', 'HEAD')
    r.plan(planText(...HEAD, ...bad, 'v: build 1 APPROVED gate same-session m ' + head + ' ' + hash('output,unit', 'test -f nope')))
    r.git('commit', '-q', '-m', 'docs(plan): gate')
    const range = r.git('rev-parse', 'origin/master') + '..HEAD'
    const full = await r.guard('--range', range)
    expect(full.code).toBe(1)
    expect(full.err).toContain('proof exited 1: test -f nope')
    const skipped = await r.guard('--range', range, '--no-proofs')
    expect(skipped.code).toBe(0)
    expect(skipped.out).toContain('proof not re-executed (--no-proofs) [v build 1]: test -f nope')
    expect(skipped.out).not.toContain('re-executing proof')
    expect((await r.guard('--range', range, '--bogus')).code).toBe(2)
    expect((await r.guard('--staged', '--no-proofs')).code).toBe(2)
  })

  test('--range accepts a born plan whose first approval was superseded later, and re-executes the current set only', async () => {
    const r = repo()
    const base = r.git('rev-parse', 'HEAD')
    writeFileSync(join(r.dir, 'freeze.txt'), 'x\n')
    r.git('add', 'freeze.txt')
    const one = ['p: build 1 output,unit\ttest -f freeze.txt', OKP[1]!]
    const lines = [...HEAD, ...one]
    const step = async (line: string, message: string): Promise<void> => {
      lines.push(line)
      r.plan(planText(...lines))
      expect((await r.guard('--staged')).code).toBe(0)
      r.git('commit', '-q', '-m', message)
    }
    r.plan(planText(...lines))
    r.git('commit', '-q', '-m', 'docs(plan): new')
    await step('v: build 1 APPROVED gate same-session m ' + r.git('rev-parse', 'HEAD') + ' ' + hash('output,unit', 'test -f freeze.txt'), 'docs(plan): gate 1')
    r.git('rm', '-q', 'freeze.txt')
    await step('p: build 2 output,unit\ttest -f README.md', 'docs(plan): amend')
    await step('v: build 2 APPROVED gate same-session m ' + r.git('rev-parse', 'HEAD') + ' ' + HOK, 'docs(plan): gate 2')
    const out = await r.guard('--range', base + '..HEAD')
    expect(out.err).toBe('')
    expect(out.code).toBe(0)
    expect(out.out).toContain('re-executing proof [v build 2]: test -f README.md')
    expect(out.out).not.toContain('freeze.txt')
  })

  test('a line stale on arrival against a committed set is refused by --staged and by --range', async () => {
    const r = repo()
    const amended = [...HEAD, ...OKP, 'p: build 2 output,unit\ttest -f README.md && test -f README.md']
    r.plan(planText(...amended))
    r.git('commit', '-q', '-m', 'docs(plan): new and amend')
    const amend = r.git('rev-parse', 'HEAD')
    r.plan(planText(...amended, 'v: build 1 APPROVED gate same-session m ' + r.git('rev-parse', 'HEAD') + ' ' + HOK))
    const refusal = 'refused: demo v build 1: proof hash ' + HOK + ' names proof set build 1, superseded by build 2; an approvable line judges the current set'
    const staged = await r.guard('--staged')
    expect(staged.code).toBe(1)
    expect(staged.err).toContain(refusal)
    expect(staged.out).not.toContain('re-executing proof')
    r.git('commit', '-q', '-m', 'docs(plan): stale gate')
    const ranged = await r.guard('--range', amend + '..HEAD')
    expect(ranged.code).toBe(1)
    expect(ranged.err).toContain(refusal)
    expect(ranged.out).not.toContain('re-executing proof')
  })

  test('--range: a superseded approval does not open a dependent after: phase', async () => {
    const r = repo()
    const base = r.git('rev-parse', 'HEAD')
    const head = r.git('rev-parse', 'HEAD')
    const v = (phase: string): string => 'v: ' + phase + ' 1 APPROVED gate same-session m ' + head + ' ' + HOK
    r.plan(planText(...HEAD, ...OKP, v('build'), 'p: build 2 output,unit\ttest -f README.md && test -f README.md', v('ship')))
    r.git('commit', '-q', '-m', 'docs(plan): born')
    const out = await r.guard('--range', base + '..HEAD')
    expect(out.code).toBe(1)
    expect(out.err).toContain('refused: demo v ship 1: after: phase build is not done')
    expect(out.out).not.toContain('re-executing proof')
  })

  test('a merge cannot revive an approval that was never judged: one parent holds it inert, the other repeats its set', async () => {
    const r = repo()
    const HN = hash('output,unit', 'test -f nope.txt')
    const P1 = 'p: build 1 output,unit\ttest -f nope.txt'
    const PS = 'p: ship 1 output,unit\ttest -f README.md'
    const P2 = 'p: build 2 output,unit\ttest -f README.md'
    const P3 = 'p: build 3 output,unit\ttest -f nope.txt'
    const c0 = [...HEAD, P1, PS]
    r.plan(planText(...c0))
    expect((await r.guard('--staged')).code).toBe(0)
    r.git('commit', '-q', '-m', 'docs(plan): new')
    const C0 = r.git('rev-parse', 'HEAD')
    const V1 = 'v: build 1 APPROVED gate same-session not-a-judge ' + C0 + ' ' + HN
    r.git('checkout', '-q', '-b', 'x')
    r.plan(planText(...c0, V1, P2))
    const inert = await r.guard('--staged')
    expect(inert.code).toBe(0)
    expect(inert.out).not.toContain('re-executing proof')
    r.git('commit', '-q', '-m', 'docs(plan): gate and amend')
    r.git('checkout', '-q', '-b', 'y', C0)
    r.plan(planText(...c0, P2))
    expect((await r.guard('--staged')).code).toBe(0)
    r.git('commit', '-q', '-m', 'docs(plan): amend')
    r.plan(planText(...c0, P2, P3))
    expect((await r.guard('--staged')).code).toBe(0)
    r.git('commit', '-q', '-m', 'docs(plan): amend back')
    const refusal = 'refused: demo p build 3: proof set build 3 repeats build 1, which a committed approvable line names; a new set must differ from every approved one'
    for (const [ours, theirs] of [['x', 'y'], ['y', 'x']]) {
      r.git('checkout', '-q', ours!)
      // Both sides changed the plan: without the merge driver git stops on a conflict, MERGE_HEAD in place.
      try { r.git('merge', '--no-commit', '--no-ff', theirs!) } catch { /* resolved by hand below */ }
      r.plan(planText(...c0, V1, P2, P3))
      const merge = await r.guard('--staged')
      expect(merge.code).toBe(1)
      expect(merge.err).toContain(refusal)
      expect(merge.out).not.toContain('re-executing proof')
      r.git('merge', '--abort')
    }
  })

  test('a hand-resolved merge may not drop the set that superseded the other parent\'s inert approval', async () => {
    const r = repo()
    const HN = hash('output,unit', 'test -f nope.txt')
    const P1 = 'p: build 1 output,unit\ttest -f nope.txt'
    const PS = 'p: ship 1 output,unit\ttest -f README.md'
    const P2 = 'p: build 2 output,unit\ttest -f README.md'
    const c0 = [...HEAD, P1, PS]
    r.plan(planText(...c0))
    expect((await r.guard('--staged')).code).toBe(0)
    r.git('commit', '-q', '-m', 'docs(plan): new')
    const V1 = 'v: build 1 APPROVED gate same-session not-a-judge ' + r.git('rev-parse', 'HEAD') + ' ' + HN
    r.git('checkout', '-q', '-b', 'x')
    r.plan(planText(...c0, V1, P2))
    expect((await r.guard('--staged')).code).toBe(0)
    r.git('commit', '-q', '-m', 'docs(plan): gate and amend')
    r.git('checkout', '-q', 'master')
    writeFileSync(join(r.dir, 'other.txt'), 'o\n')
    r.git('add', 'other.txt')
    r.git('commit', '-q', '-m', 'chore: other')
    r.git('merge', '--no-commit', '--no-ff', 'x')
    r.plan(planText(...c0, V1))
    const dropped = await r.guard('--staged')
    expect(dropped.code).toBe(1)
    expect(dropped.err).toContain('refused: demo p build 2: line of a merge parent changed or removed; proof sets change only through amend, which appends')
    expect(dropped.out).not.toContain('re-executing proof')
    r.plan(planText(...c0, V1, P2))
    const kept = await r.guard('--staged')
    expect(kept.code).toBe(0)
    expect(kept.out).not.toContain('re-executing proof')
  })

  test('a hand-resolved merge may not reopen a plan the other parent abandoned', async () => {
    const r = repo()
    const c0 = [...HEAD, 'p: build 1 output,unit\ttest -f nope.txt', 'p: ship 1 output,unit\ttest -f README.md']
    r.plan(planText(...c0))
    r.git('commit', '-q', '-m', 'docs(plan): new')
    const gone = 'abandon: ' + r.git('rev-parse', 'HEAD') + '\towner dropped it'
    r.git('checkout', '-q', '-b', 'x')
    r.plan(planText(...c0, gone))
    r.git('commit', '-q', '-m', 'docs(plan): abandon')
    r.git('checkout', '-q', 'master')
    writeFileSync(join(r.dir, 'other.txt'), 'o\n')
    r.git('add', 'other.txt')
    r.git('commit', '-q', '-m', 'chore: other')
    r.git('merge', '--no-commit', '--no-ff', 'x')
    r.plan(planText(...c0) + 'edited\n')
    const dropped = await r.guard('--staged')
    expect(dropped.code).toBe(1)
    expect(dropped.err).toContain('refused: demo abandon: end line of a merge parent removed; an ended plan stays ended')
    r.plan(planText(...c0, gone) + 'edited\n')
    expect((await r.guard('--staged')).code).toBe(0)
  })

  test('--range --no-proofs still refuses a cannot-fail proof and a hand edit of a committed line', async () => {
    const r = repo()
    const triv = ['p: build 1 output,unit\ttrue', 'p: ship 1 output,unit\ttrue']
    r.plan(planText(...HEAD, ...triv))
    r.git('commit', '-q', '-m', 'docs(plan): new')
    const head = r.git('rev-parse', 'HEAD')
    r.plan(planText(...HEAD, ...triv, 'v: build 1 APPROVED gate same-session m ' + head + ' ' + hash('output,unit', 'true')))
    r.git('commit', '-q', '-m', 'docs(plan): gate')
    const trivial = await r.guard('--range', r.git('rev-parse', 'origin/master') + '..HEAD', '--no-proofs')
    expect(trivial.code).toBe(1)
    expect(trivial.err).toContain('proof cannot fail (only true, :, exit 0, echo or printf): true')

    const e = repo()
    e.plan(planText(...HEAD, ...OKP))
    e.git('commit', '-q', '-m', 'docs(plan): new')
    const eh = e.git('rev-parse', 'HEAD')
    const line = 'v: build 1 REQUEST_CHANGES gate same-session m ' + eh + ' ' + HOK
    e.plan(planText(...HEAD, ...OKP, line))
    e.git('commit', '-q', '-m', 'docs(plan): gate')
    const gated = e.git('rev-parse', 'HEAD')
    e.plan(planText(...HEAD, ...OKP, line.replace('REQUEST_CHANGES', 'APPROVED')))
    e.git('commit', '-q', '-m', 'docs(plan): edit')
    const edited = await e.guard('--range', gated + '..HEAD', '--no-proofs')
    expect(edited.code).toBe(1)
    expect(edited.err).toContain('line changed or removed; committed lines are append-only')
  })

  test('R6 at the gate: cli/package.json alone keeps a normal plan normal; scripts/ci/x.sh raises it', async () => {
    const agents = [
      '- Always-review paths: scripts/ci/**, cli/package.json, cli/bun.lock, models.json',
      '- High-risk paths: scripts/ci/**, cli/package.json, cli/bun.lock',
      '- Review-exempt paths: cli/package.json, cli/bun.lock',
      '',
    ].join('\n')
    const gateWith = async (paths: string[]): Promise<{ code: number; err: string }> => {
      const r = repo()
      writeFileSync(join(r.dir, 'AGENTS.md'), agents)
      r.git('add', 'AGENTS.md')
      r.git('commit', '-q', '-m', 'docs: agents')
      r.git('update-ref', 'refs/remotes/origin/master', 'HEAD')
      r.plan(planText(...HEAD, ...OKP))
      r.git('commit', '-q', '-m', 'docs(plan): new')
      const judged = r.git('rev-parse', 'HEAD')
      for (const path of paths) {
        mkdirSync(join(r.dir, path, '..'), { recursive: true })
        writeFileSync(join(r.dir, path), '{}\n')
        r.git('add', path)
      }
      r.plan(planText(...HEAD, ...OKP, 'v: build 1 APPROVED gate same-session m ' + judged + ' ' + HOK))
      return r.guard('--staged')
    }
    expect((await gateWith(['cli/package.json', 'cli/bun.lock'])).code).toBe(0)
    expect((await gateWith(['models.json'])).code).toBe(0)
    const raised = await gateWith(['cli/package.json', 'scripts/ci/x.sh'])
    expect(raised.code).toBe(1)
    expect(raised.err).toContain('high-risk')
  })

  test('R6 SELF-GRANT: a Review-exempt entry needs an owner decision line naming it, added to a plan Log in the same diff', async () => {
    const r = repo()
    const LOG = '\n## Log\n- 2026-12-18T00:00:00Z — build — start — seed\n'
    const owner = (glob: string): string => '- 2026-12-18T00:01:00Z — build — decision — owner 2026-12-18: approve Review-exempt ' + glob + '\n'
    const agents = (list: string): void => {
      writeFileSync(join(r.dir, 'AGENTS.md'), '- Review-exempt paths: ' + list + '\n')
      r.git('add', 'AGENTS.md')
    }
    agents('cli/package.json')
    r.plan(planText(...HEAD, ...OKP) + LOG)
    r.git('commit', '-q', '-m', 'docs: seed')
    const seeded = r.git('rev-parse', 'HEAD')
    agents('cli/package.json, scripts/ci/**')
    const bare = await r.guard('--staged')
    expect(bare.code).toBe(1)
    expect(bare.err).toContain('refused: AGENTS.md Review-exempt: R6 SELF-GRANT: adds scripts/ci/**')
    r.plan(planText(...HEAD, ...OKP) + LOG + owner('cli/bun.lock'))
    expect((await r.guard('--staged')).code).toBe(1)
    r.plan(planText(...HEAD, ...OKP) + LOG + owner('scripts/ci/**'))
    expect((await r.guard('--staged')).code).toBe(0)
    r.plan(planText(...HEAD, ...OKP) + LOG)
    writeFileSync(join(r.dir, 'AGENTS.md'), '# policy\n- Review-exempt paths: cli/package.json\n')
    r.git('add', 'AGENTS.md')
    expect((await r.guard('--staged')).code).toBe(0)
    agents('cli/package.json, scripts/ci/**')
    r.git('commit', '-q', '-m', 'docs: widen')
    const range = await r.guard('--range', seeded + '..HEAD')
    expect(range.code).toBe(1)
    expect(range.err).toContain('R6 SELF-GRANT')
  })

  test('R6 SELF-GRANT: only a decision line that is new in the first ## Log approves', async () => {
    const r = repo()
    const SEED = '\n## Log\n- 2026-12-18T00:00:00Z — build — start — seed\n'
    const OWNER = '- 2026-12-18T00:01:00Z — build — decision — owner 2026-12-18: approve Review-exempt scripts/ci/**'
    const agents = (list: string): void => {
      writeFileSync(join(r.dir, 'AGENTS.md'), '- Review-exempt paths: ' + list + '\n')
      r.git('add', 'AGENTS.md')
    }
    /** Whether --staged and --range both take the widened list, the plan body going from old to next. */
    const approves = async (old: string, next: string): Promise<boolean> => {
      agents('cli/package.json')
      r.plan(planText(...HEAD, ...OKP) + old)
      r.git('commit', '-q', '--allow-empty', '-m', 'docs: seed')
      const seeded = r.git('rev-parse', 'HEAD')
      agents('cli/package.json, scripts/ci/**')
      r.plan(planText(...HEAD, ...OKP) + next)
      const staged = await r.guard('--staged')
      r.git('commit', '-q', '-m', 'docs: widen')
      const range = await r.guard('--range', seeded + '..HEAD')
      for (const out of [staged, range]) if (out.code !== 0) expect(out.err).toContain('R6 SELF-GRANT: adds scripts/ci/**')
      expect(range.code).toBe(staged.code)
      return staged.code === 0
    }
    expect(await approves(SEED, SEED + OWNER + '\n')).toBe(true)
    expect(await approves(SEED, SEED + OWNER + ' \n  continued\n')).toBe(true)
    expect(await approves(SEED, SEED + OWNER + '\r\n')).toBe(true)
    expect(await approves(SEED, SEED + OWNER + '\r\n  continued\n')).toBe(true)
    // an approval already committed is spent, whatever changes around it
    expect(await approves(SEED + OWNER + '\n', SEED + OWNER + '\n- more\n')).toBe(false)
    expect(await approves(SEED + OWNER + ' \n  continued\n', SEED + OWNER + ' \n')).toBe(false)
    expect(await approves(SEED + OWNER + ' \n', SEED + OWNER + ' \n  continued\n')).toBe(false)
    expect(await approves(SEED + OWNER + '\n', SEED + OWNER + ' \n  continued\n')).toBe(false)
    // another kind, or another section
    for (const kind of ['note', 'done', 'blocked']) expect(await approves(SEED, SEED + OWNER.replace('— decision —', '— ' + kind + ' —') + '\n'), kind).toBe(false)
    expect(await approves(SEED, SEED + '\n## Log\n' + OWNER + '\n')).toBe(false)
    expect(await approves(SEED, SEED + '\n## Validation\n' + OWNER + '\n')).toBe(false)
    // any place approves; a garbled dash does not, with or without a real one elsewhere in the plan
    for (const place of ['/build', 'build/', 'build/t1']) expect(await approves(SEED, SEED + OWNER.replace('— build —', '— ' + place + ' —') + '\n'), place).toBe(true)
    const garbled = OWNER.replaceAll('—', '\xe2\x80\x94')
    expect(await approves(SEED, SEED + garbled + '\n')).toBe(false)
    expect(await approves('\n## Log\n', '\n## Log\n' + garbled + '\n')).toBe(false)
  })

  test('R6 SELF-GRANT: an owner line approves only the exact glob it names; a shrunk High-risk or Always-review list needs one too', async () => {
    const r = repo()
    const LOG = '\n## Log\n- 2026-12-18T00:00:00Z — build — start — seed\n'
    const says = (text: string): string => '- 2026-12-18T00:01:00Z — build — decision — owner 2026-12-18: ' + text + '\n'
    const policy = (exempt: string, high = 'scripts/ci/**, cli/src/plan/**', always = 'scripts/ci/**, AGENTS.md'): void => {
      writeFileSync(join(r.dir, 'AGENTS.md'), '- Always-review paths: ' + always + '\n- High-risk paths: ' + high + '\n- Review-exempt paths: ' + exempt + '\n')
      r.git('add', 'AGENTS.md')
    }
    const withOwner = (text: string | null): void => r.plan(planText(...HEAD, ...OKP) + LOG + (text === null ? '' : says(text)))
    // An AGENTS.md absent at the base widens nothing: a first add passes with no plan line.
    policy('cli/package.json')
    expect((await r.guard('--staged')).code).toBe(0)
    withOwner(null)
    r.git('commit', '-q', '-m', 'docs: seed')
    const refusedFor = async (exempt: string, owner: string): Promise<string> => {
      policy(exempt)
      withOwner(owner)
      const out = await r.guard('--staged')
      expect(out.code).toBe(1)
      return out.err
    }
    expect(await refusedFor('cli/package.json, **', 'approve Review-exempt docs/**')).toContain('adds ** to Review-exempt paths')
    const many = await refusedFor('cli/package.json, scripts/ci/**, **, *, ci/**', 'approve Review-exempt scripts/ci/**')
    expect(many).toContain('adds ci/** to Review-exempt paths')
    expect(many).not.toContain('adds scripts/ci/** to')
    await refusedFor('cli/package.json, scripts/ci/**', 'reject Review-exempt scripts/ci/**')
    await refusedFor('cli/package.json, scripts/ci/**', 'scripts/ci/** stays under review')
    policy('cli/package.json, scripts/ci/**')
    withOwner('approve Review-exempt `scripts/ci/**`')
    expect((await r.guard('--staged')).code).toBe(0)
    policy('cli/package.json', '')
    withOwner(null)
    const emptied = await r.guard('--staged')
    expect(emptied.code).toBe(1)
    expect(emptied.err).toContain('removes cli/src/plan/** from High-risk paths')
    policy('cli/package.json', 'scripts/ci/**')
    withOwner('approve removing cli/src/plan/** from High-risk paths')
    expect((await r.guard('--staged')).code).toBe(0)
    policy('cli/package.json', undefined, 'scripts/ci/**')
    withOwner('approve removing AGENTS.md from High-risk paths')
    const always = await r.guard('--staged')
    expect(always.code).toBe(1)
    expect(always.err).toContain('removes AGENTS.md from Always-review paths')
    withOwner('approve removing AGENTS.md from Always-review paths')
    expect((await r.guard('--staged')).code).toBe(0)
  })

  test('R6 SELF-GRANT: a new High-risk list removes what it drops from Always-review; the phrase starts the owner text; a strictly broader glob tightens', async () => {
    const r = repo()
    const LOG = '\n## Log\n- 2026-12-18T00:00:00Z — build — start — seed\n'
    const says = (...texts: string[]): string => texts.map((t) => '- 2026-12-18T00:01:00Z — build — decision — owner 2026-12-18: ' + t + '\n').join('')
    const put = (text: string): void => {
      writeFileSync(join(r.dir, 'AGENTS.md'), text)
      r.git('add', 'AGENTS.md')
    }
    const withOwner = (...texts: string[]): void => r.plan(planText(...HEAD, ...OKP) + LOG + says(...texts))
    const code = async (): Promise<{ code: number; err: string }> => r.guard('--staged')
    const ALWAYS = '- Always-review paths: scripts/ci/**, AGENTS.md\n'
    const EXEMPT = '- Review-exempt paths: cli/package.json\n'
    for (const baseHigh of ['', '- High-risk paths:\n']) {
      put(ALWAYS + baseHigh + EXEMPT)
      withOwner()
      r.git('commit', '-q', '-m', 'docs: seed ' + baseHigh.length)
      put(ALWAYS + '- High-risk paths: nothing/matches\n' + EXEMPT)
      const added = await code()
      expect(added.code).toBe(1)
      expect(added.err).toContain('removes scripts/ci/** from High-risk paths')
      expect(added.err).toContain('removes AGENTS.md from High-risk paths')
      withOwner('approve removing scripts/ci/** from High-risk paths')
      expect((await code()).code).toBe(1)
      withOwner('approve removing scripts/ci/** from High-risk paths', 'approve removing AGENTS.md from High-risk paths')
      expect((await code()).code).toBe(0)
      withOwner()
      put(ALWAYS + '- High-risk paths: scripts/ci/**, AGENTS.md\n' + EXEMPT)
      expect((await code()).code).toBe(0)
      put(ALWAYS + baseHigh + EXEMPT)
    }
    const HIGH = '- High-risk paths: scripts/ci/**, cli/src/plan/**\n'
    put(ALWAYS + HIGH + EXEMPT)
    withOwner()
    r.git('commit', '-q', '-m', 'docs: high')
    const WIDE = '- Review-exempt paths: cli/package.json, scripts/ci/**\n'
    for (const text of ['I do not approve Review-exempt scripts/ci/**', 'approve Review-exempt scripts/ci/** and **', 'approve Review-exempt scripts/ci/**..']) {
      put(ALWAYS + HIGH + WIDE)
      withOwner(text)
      expect((await code()).code).toBe(1)
    }
    withOwner('approve Review-exempt scripts/ci/**.')
    expect((await code()).code).toBe(0)
    // Trailing whitespace after the one period still approves; two periods still refuse.
    for (const text of ['approve Review-exempt scripts/ci/**. ', 'approve Review-exempt scripts/ci/**.  ', 'approve Review-exempt scripts/ci/**.\t']) {
      withOwner(text)
      expect((await code()).code).toBe(0)
    }
    withOwner('approve Review-exempt scripts/ci/**.. ')
    expect((await code()).code).toBe(1)
    withOwner()
    // Moving a glob from Always-review to High-risk alone is not a tightening: zhrn check risk reads only Always-review.
    put('- Always-review paths: AGENTS.md\n' + HIGH + EXEMPT)
    const moved = await code()
    expect(moved.code).toBe(1)
    expect(moved.err).toContain('removes scripts/ci/** from Always-review paths')
    withOwner('approve removing scripts/ci/** from Always-review paths')
    expect((await code()).code).toBe(0)
    withOwner()
    // Only the Log line's own "decision — owner <date>:" marker opens the owner text.
    put(ALWAYS + HIGH + WIDE)
    r.plan(planText(...HEAD, ...OKP) + LOG + '- 2026-12-18T00:01:00Z — build — decision — owner note — decision — owner 2026-12-18: approve Review-exempt scripts/ci/**\n')
    expect((await code()).code).toBe(1)
    withOwner()
    put('- Always-review paths: scripts/**, AGENTS.md\n- High-risk paths: scripts/**, cli/**\n' + EXEMPT)
    expect((await code()).code).toBe(0)
    put(ALWAYS + '- High-risk paths: scripts/c*, cli/src/plan/**\n' + EXEMPT)
    const narrower = await code()
    expect(narrower.code).toBe(1)
    expect(narrower.err).toContain('removes scripts/ci/** from High-risk paths')
    put(ALWAYS + '- High-risk paths: scripts/ci/*, cli/src/plan/**\n' + EXEMPT)
    expect((await code()).code).toBe(1)
    // A prefix with a glob metacharacter is never read as broader.
    put(ALWAYS + '- High-risk paths: scripts/ci/**, cli/src/plan/**, c?i/x/**\n' + EXEMPT)
    r.git('commit', '-q', '-m', 'docs: meta')
    put(ALWAYS + '- High-risk paths: scripts/ci/**, cli/src/plan/**, c?i/**\n' + EXEMPT)
    const meta = await code()
    expect(meta.code).toBe(1)
    expect(meta.err).toContain('removes c?i/x/** from High-risk paths')
    // An extglob or brace prefix is never read as broader either.
    // The list splits on commas, so {a,b}/x/** is read as {a and b}/x/**: that case exercises the }.
    for (const [prefix, removed] of [['+(scripts)', '+(scripts)'], ['@(a|b)', '@(a|b)'], ['!(x)', '!(x)'], ['{a,b}', 'b}']]) {
      put(ALWAYS + '- High-risk paths: scripts/ci/**, cli/src/plan/**, ' + prefix + '/x/**\n' + EXEMPT)
      r.git('commit', '-q', '-m', 'docs: ' + prefix)
      put(ALWAYS + '- High-risk paths: scripts/ci/**, cli/src/plan/**, ' + prefix + '/**\n' + EXEMPT)
      const ext = await code()
      expect(ext.code).toBe(1)
      expect(ext.err).toContain('removes ' + removed + '/x/** from High-risk paths')
    }
  })

  test('R6 SELF-GRANT: a first AGENTS.md on an unborn HEAD passes', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'zhrn-guard-unborn-'))
    const env: Record<string, string | undefined> = { PATH: process.env['PATH'], HOME: dir, GIT_CONFIG_NOSYSTEM: '1' }
    Bun.spawnSync(['git', 'init', '-q', '-b', 'master'], { cwd: dir, env })
    writeFileSync(join(dir, 'AGENTS.md'), '- Review-exempt paths: scripts/ci/**\n')
    Bun.spawnSync(['git', 'add', 'AGENTS.md'], { cwd: dir, env })
    let err = ''
    const code = await runGuard(['--staged'], { cwd: dir, env, stdout: () => {}, stderr: (t) => { err += t } })
    expect(err).toBe('')
    expect(code).toBe(0)
  })

  test('R4 latency: one git spawn when no v line is added, at most two on the gate path', async () => {
    const r = repo()
    expect(await r.spawns('--staged')).toEqual(['diff --cached'])
    r.plan(planText(...HEAD, ...OKP))
    expect(await r.spawns('--staged')).toEqual(['diff --cached'])
    r.git('commit', '-q', '-m', 'docs(plan): new')
    const judged = r.git('rev-parse', 'HEAD')
    r.plan(planText(...HEAD, ...OKP, 'p: ship 2 output,unit\ttest -f README.md'))
    expect(await r.spawns('--staged')).toEqual(['diff --cached'])
    r.git('commit', '-q', '-m', 'docs(plan): amend')
    r.plan(planText(...HEAD, ...OKP, 'p: ship 2 output,unit\ttest -f README.md', 'v: build 1 APPROVED gate same-session m ' + judged + ' ' + HOK))
    const gate = await r.spawns('--staged')
    expect(gate[0]).toBe('diff --cached')
    expect(gate.length).toBeLessThanOrEqual(2)
  })

  test('--staged refuses a new APPROVED line whose proof fails at the repository root', async () => {
    const r = repo()
    const proofs = ['p: build 1 output,unit\ttest -f missing.txt', OKP[1]!]
    r.plan(planText(...HEAD, ...proofs, 'v: build 1 APPROVED gate same-session m ' + r.git('rev-parse', 'HEAD') + ' ' + hash('output,unit', 'test -f missing.txt')))
    const out = await r.guard('--staged')
    expect(out.code).toBe(1)
    expect(out.err).toContain('refused: demo v build 1: proof exited 1: test -f missing.txt')
  })

  test('--staged raises the lane when the commit touches an always-review path (R6)', async () => {
    const r = repo()
    writeFileSync(join(r.dir, 'package.json'), '{}\n')
    r.git('add', 'package.json')
    r.plan(planText(...HEAD, ...OKP, 'v: build 1 APPROVED gate same-session m ' + r.git('rev-parse', 'HEAD') + ' ' + HOK))
    const out = await r.guard('--staged')
    expect(out.code).toBe(1)
    expect(out.err).toContain('R3: the lane is high-risk')
  })

  test('--staged checks R8 against models.json and the range since the default branch', async () => {
    const r = repo()
    writeFileSync(join(r.dir, 'models.json'), '{"judges": ["opus"]}\n')
    r.git('add', '.')
    r.git('commit', '-q', '-m', 'chore: models')
    r.git('update-ref', 'refs/remotes/origin/master', 'HEAD')
    const fork = r.git('rev-parse', 'HEAD')
    writeFileSync(join(r.dir, 'work.txt'), 'w\n')
    r.git('add', '.')
    r.git('commit', '-q', '-m', 'feat: work')
    const head = r.git('rev-parse', 'HEAD')
    const HR = ['lane: high-risk', ...HEAD.slice(1)]
    const P3 = ['p: build 1 output,unit,integration\ttest -f work.txt', 'p: ship 1 output,unit,integration\ttest -f work.txt']
    const h = hash('output,unit,integration', 'test -f work.txt')
    r.plan(planText(...HR, ...P3, 'v: build 1 APPROVED full independent claude-opus-5-5 ' + head + ' ' + h))
    expect((await r.guard('--staged')).code).toBe(0)
    r.plan(planText(...HR, ...P3, 'v: build 1 APPROVED full independent claude-sonnet-5-5 ' + head + ' ' + h))
    expect((await r.guard('--staged')).err).toContain('R8: judge model claude-sonnet-5-5 is not a judge in models.json: opus')
    const stale = r.git('rev-parse', fork + '~1')
    r.plan(planText(...HR, ...P3, 'v: build 1 APPROVED full independent opus ' + stale + ' ' + h))
    expect((await r.guard('--staged')).err).toContain('R8: judged sha ' + stale.slice(0, 12) + ' is not in the range')
  })

  test('--staged takes merge parents as trailing arguments: their lines are old', async () => {
    const r = repo()
    r.plan(planText(...HEAD, ...OKP))
    r.git('commit', '-q', '-m', 'docs(plan): new')
    const base = r.git('rev-parse', 'HEAD')
    const failing = ['p: build 1 output,unit\ttest -f gone.txt', OKP[1]!]
    const line = 'v: build 1 APPROVED gate same-session m ' + base + ' ' + hash('output,unit', 'test -f gone.txt')
    r.git('checkout', '-q', '-b', 'side')
    r.plan(planText(...HEAD, ...failing))
    r.git('commit', '-q', '-m', 'docs(plan): side')
    r.plan(planText(...HEAD, ...failing, line))
    r.git('commit', '-q', '-m', 'docs(plan): side gate')
    const side = r.git('rev-parse', 'HEAD')
    r.git('checkout', '-q', 'master')
    r.git('checkout', '-q', side, '--', PATH)
    // The staged copy is the parent's: the p edit is still refused, the v line is not re-run.
    const out = await r.guard('--staged', side)
    expect(out.out).toBe('')
    expect(out.err).toBe('refused: demo p build 1: line changed or removed; proof sets change only through amend, which appends; next: git stash push -u -- ' + PATH + '\n')
  })

  test('--range guards the plan between two commits, and an empty-tree base works', async () => {
    const r = repo()
    const base = r.git('rev-parse', 'HEAD')
    r.plan(planText(...HEAD, ...OKP))
    r.git('commit', '-q', '-m', 'docs(plan): new')
    const mid = r.git('rev-parse', 'HEAD')
    r.plan(planText('lane: tiny', ...HEAD.slice(1), ...OKP))
    r.git('commit', '-q', '-m', 'docs(plan): edit')
    expect((await r.guard('--range', base + '..' + mid)).code).toBe(0)
    const out = await r.guard('--range', mid + '..HEAD')
    expect(out.code).toBe(1)
    expect(out.err).toContain('refused: demo lane: changed from normal to tiny')
    expect((await r.guard('--range', '4b825dc642cb6eb9a060e54bf8d69288fbee4904..' + mid)).code).toBe(0)
  })

  test('a malformed block and a removed block are refused', async () => {
    const r = repo()
    r.plan(planText(...HEAD, ...OKP))
    r.git('commit', '-q', '-m', 'docs(plan): new')
    r.plan(planText(...HEAD, ...OKP, 'v: build one'))
    expect((await r.guard()).err).toContain('refused: demo v: line 10: needs <phase> <seq>')
    r.plan('# demo\n')
    expect((await r.guard()).err).toContain('refused: demo block: the zhrn-plan block was removed')
  })

  test('R8 staged: an old-shape high-risk entry with an allowed judge resolves the judge range', async () => {
    // G3 of core-plan-model: a judge_profile: line is not checked, whatever judgeProfiles lists
    const r = repo()
    writeFileSync(join(r.dir, 'models.json'), '{"judges":["opus"],"judgeProfiles":{"capable":{"tier":"default"}}}\n')
    r.git('add', 'models.json')
    r.plan(oldPlan('high-risk', []))
    r.git('commit', '-q', '-m', 'docs(plan): old shape')
    r.git('update-ref', 'refs/remotes/origin/master', 'HEAD')
    const head = r.git('rev-parse', 'HEAD')
    const entry = '- 2026-01-01T00:00:00Z — phase `build` — verdict: APPROVED — mode: full\n  - `test -f README.md` — rc=0\n  - proof_classes: output, unit, integration\n  - judge: independent\n  - judge_model: claude-opus-5-5\n  - judged_sha: ' + head + '\n  - judge_profile: frontier'
    r.plan(oldPlan('high-risk', [entry]))
    const out = await r.guard('--staged')
    expect(out.err).toBe('')
    expect(out.code).toBe(0)
  })

  test('R8 staged: an old-shape high-risk entry rejects a disallowed model and an out-of-range sha', async () => {
    const r = repo()
    writeFileSync(join(r.dir, 'models.json'), '{"judges":["opus"]}\n')
    r.git('add', 'models.json')
    r.plan(oldPlan('high-risk', []))
    r.git('commit', '-q', '-m', 'docs(plan): old shape')
    r.git('update-ref', 'refs/remotes/origin/master', 'HEAD')
    const head = r.git('rev-parse', 'HEAD')
    const entry = (model: string, sha: string): string => '- 2026-01-01T00:00:00Z — phase `build` — verdict: APPROVED — mode: full\n  - `test -f README.md` — rc=0\n  - proof_classes: output, unit, integration\n  - judge: independent\n  - judge_model: ' + model + '\n  - judged_sha: ' + sha
    r.plan(oldPlan('high-risk', [entry('claude-sonnet-5-5', head)]))
    expect((await r.guard('--staged')).err).toContain('R8: judge model claude-sonnet-5-5 is not a judge in models.json: opus')
    r.plan(oldPlan('high-risk', [entry('claude-opus-5-5', r.git('rev-parse', 'HEAD~1'))]))
    expect((await r.guard('--staged')).err).toContain('R8: judged sha ' + r.git('rev-parse', 'HEAD~1').slice(0, 12) + ' is not in the range')
  })

  test('an unmigrated five-section plan is still guarded through the staged path (R12)', async () => {
    const r = repo()
    r.plan(oldPlan('normal', [ENTRY.replace('bun test', 'test -f README.md')]))
    expect((await r.guard()).code).toBe(0)
    r.git('commit', '-q', '-m', 'docs(plan): old shape')
    r.plan(oldPlan('normal', [ENTRY.replace('bun test', 'test -f README.md').replace('APPROVED', 'REQUEST_CHANGES')]))
    const out = await r.guard()
    expect(out.code).toBe(1)
    expect(out.err).toContain('refused: demo Validation: entry removed or rewritten (append-only)')
  })

  test('migrate in place: exactly what migrate writes is accepted without re-running old verdicts', async () => {
    const r = repo()
    const body = migrateBody(r.git('rev-parse', 'HEAD'))
    r.plan(body)
    r.git('commit', '-q', '-m', 'docs(plan): old shape')
    r.plan(migrate(body))
    expect(await r.guard()).toEqual({ code: 0, err: '', out: '' })
  })

  test('migrate in place: a hand-written block over the same body goes through every rule (finding 1)', async () => {
    const r = repo()
    const body = migrateBody(r.git('rev-parse', 'HEAD'))
    r.plan(body)
    r.git('commit', '-q', '-m', 'docs(plan): old shape')
    const bad = 'test -f never.txt'
    const h = hash('output,unit,integration', bad)
    const forged = (lane: string, line: string): string =>
      ['---', 'zhrn-plan: 1', 'lane: ' + lane, 'phase: build', 'p: build 1 output,unit,integration\t' + bad, line, 'close: ' + SHA2, '---', ''].join('\n') + body
    r.plan(forged('high-risk', 'v: build 1 APPROVED full independent bogus-model ' + SHA2 + ' ' + h))
    const out = await r.guard()
    expect(out.code).toBe(1)
    expect(out.err).toContain('refused: demo base: changed')
    expect(out.err).toContain('refused: demo p build 1: line changed or removed')
    expect(out.err).toContain('refused: demo v build 1: line changed or removed')
    r.plan(forged('tiny', 'v: build 1 APPROVED bounded same-session x ' + SHA2 + ' ' + hash('output', bad)))
    expect((await r.guard()).err).toContain('refused: demo lane: changed from high-risk to tiny')
  })

  test('no default branch fails closed: lane high-risk, judge range unresolved, unless ZHRN_DEFAULT_BRANCH names one (finding 2)', async () => {
    const r = repo(false)
    r.plan(planText(...HEAD, ...OKP))
    r.git('commit', '-q', '-m', 'docs(plan): new')
    r.plan(planText(...HEAD, ...OKP, 'v: build 1 APPROVED gate same-session m ' + r.git('rev-parse', 'HEAD') + ' ' + HOK))
    const out = await r.guard('--staged')
    expect(out.code).toBe(1)
    // The refusal names the cause (no default branch) and its fix, within the 40-token line cap.
    const r3 = out.err.split('\n').find(l => l.startsWith('refused: '))
    expect(r3).toBe('refused: demo v build 1: R3: no default branch resolves, so the lane is judged high-risk; next: git push -u origin HEAD, or set ZHRN_DEFAULT_BRANCH=<branch>')
    expect(Buffer.byteLength(r3 ?? '')).toBeLessThanOrEqual(160)
    r.plan(planText(...HEAD, ...OKP, 'v: build 1 APPROVED full independent opus ' + r.git('rev-parse', 'HEAD') + ' ' + HOK))
    expect((await r.guard('--staged')).err).toContain('no default branch resolves')
    r.plan(planText(...HEAD, ...OKP, 'v: build 1 APPROVED gate same-session m ' + r.git('rev-parse', 'HEAD') + ' ' + HOK))
    r.env['ZHRN_DEFAULT_BRANCH'] = 'master'
    expect((await r.guard('--staged')).code).toBe(0)
  })

  test('a plan emptied to 0 bytes or deleted is refused like a removed block; the close move is not (finding 4)', async () => {
    const r = repo()
    r.plan(planText(...HEAD, ...OKP))
    r.git('commit', '-q', '-m', 'docs(plan): new')
    r.plan('')
    const empty = await r.guard()
    expect(empty.code).toBe(1)
    expect(empty.err).toContain('refused: demo block: the zhrn-plan block was removed')
    r.git('rm', '-q', '-f', PATH)
    const gone = await r.guard()
    expect(gone.code).toBe(1)
    expect(gone.err).toContain('refused: demo block: the plan was deleted')
    r.git('reset', '-q', '--hard')
    mkdirSync(join(r.dir, 'docs'), { recursive: true })
    r.git('mv', PATH, 'docs/demo.md')
    const moved = await r.guard()
    expect(moved.code).toBe(1)
    expect(moved.err).toContain('refused: demo block: the plan was deleted')
    r.git('reset', '-q', '--hard')
    r.plan(oldPlan('normal', [ENTRY.replace('bun test', 'test -f README.md')]), '.monows/plans/active/old.md')
    r.git('commit', '-q', '-m', 'docs(plan): old shape')
    r.plan('', '.monows/plans/active/old.md')
    expect((await r.guard()).err).toContain('refused: old Validation: entry removed or rewritten')
    // A block on top of a rewritten old body would hide the rewrite from the old-shape rule.
    const oldBody = oldPlan('normal', [ENTRY.replace('bun test', 'test -f README.md')])
    r.plan(planText(...HEAD, ...OKP).replace(/\n*$/, '\n') + oldBody.replace('APPROVED', 'REQUEST_CHANGES'), '.monows/plans/active/old.md')
    const hidden = await r.guard()
    expect(hidden.code).toBe(1)
    expect(hidden.err).toContain('refused: old block: a block was added over a changed plan body')
  })

  test('round 3: typechange, unmigratable old body, runnable deletion next, close-move exemption', async () => {
    const r = repo()
    const sh = (cmd: string): void => {
      const res = Bun.spawnSync(['sh', '-c', cmd], { cwd: r.dir, env: r.env, stdout: 'pipe', stderr: 'pipe' })
      if (res.exitCode !== 0) throw new Error(cmd + ': ' + res.stderr.toString())
    }
    const nextOf = (err: string): string => /; next: (.*)$/m.exec(err)?.[1] ?? ''
    r.plan(planText(...HEAD, ...OKP))
    r.git('commit', '-q', '-m', 'docs(plan): new')

    // 1: plan -> symlink (T) is refused, staged and in --range, and so is symlink -> a forged closed block.
    sh('rm ' + PATH + ' && ln -s ../../../README.md ' + PATH + ' && git add ' + PATH)
    const link = await r.guard()
    expect(link.code).toBe(1)
    expect(link.err).toContain('refused: demo block: a plan is a regular file')
    r.git('commit', '-q', '-m', 'docs(plan): symlink')
    expect((await r.guard('--range', 'HEAD~1..HEAD')).err).toContain('refused: demo block: a plan is a regular file')
    sh('rm ' + PATH)
    r.plan(planText('lane: tiny', 'base: ' + SHA + ' rc=0', 'phase: build', 'p: build 1 output\ttest -f README.md', 'v: build 1 APPROVED gate same-session m ' + SHA2 + ' ' + hash('output', 'test -f README.md'), 'close: ' + SHA2))
    const forged = await r.guard()
    expect(forged.code).toBe(1)
    expect(forged.err).toContain('refused: demo block: a plan is a regular file')
    r.git('commit', '-q', '-m', 'docs(plan): forged')
    expect((await r.guard('--range', 'HEAD~1..HEAD')).err).toContain('refused: demo block: a plan is a regular file')
    r.git('reset', '-q', '--hard', 'HEAD~2')

    // 3: the deletion next runs after git rm and after git mv, and the guard then passes.
    r.git('rm', '-q', PATH)
    const gone = await r.guard()
    expect(gone.code).toBe(1)
    sh(nextOf(gone.err))
    expect((await r.guard()).code).toBe(0)
    mkdirSync(join(r.dir, 'docs'), { recursive: true })
    r.git('mv', PATH, 'docs/demo.md')
    const moved = await r.guard()
    expect(moved.code).toBe(1)
    sh(nextOf(moved.err))
    expect((await r.guard()).code).toBe(0)
    r.git('reset', '-q', '--hard')

    // 4: the close move is exempt only when completed/<slug>.md arrives in the same diff.
    const COMPLETED = '.monows/plans/completed/demo.md'
    mkdirSync(join(r.dir, '.monows/plans/completed'), { recursive: true })
    r.git('mv', PATH, COMPLETED)
    expect((await r.guard()).err).not.toContain('the plan was deleted')
    r.git('commit', '-q', '-m', 'docs(plan): moved', '--no-verify')
    r.plan(planText(...HEAD, ...OKP))
    r.git('commit', '-q', '-m', 'docs(plan): again')
    r.git('rm', '-q', PATH)
    const again = await r.guard()
    expect(again.code).toBe(1)
    expect(again.err).toContain('refused: demo block: the plan was deleted')
    r.git('reset', '-q', '--hard')
    // 4b: a rename onto completed/<slug>.md from another plan is not the close move (judge-guard round 3).
    const DECOY = '.monows/plans/completed/decoy.md'
    r.plan(planText('lane: tiny', 'base: ' + SHA + ' rc=0', 'phase: build', 'p: build 1 output\ttest -f README.md', 'v: build 1 APPROVED gate same-session m ' + SHA2 + ' ' + hash('output', 'test -f README.md'), 'close: ' + SHA2), DECOY)
    r.git('commit', '-q', '-m', 'docs(plan): decoy')
    r.git('rm', '-q', COMPLETED)
    r.git('commit', '-q', '-m', 'docs(plan): free the name', '--no-verify')
    r.git('rm', '-q', PATH)
    r.git('mv', DECOY, COMPLETED)
    const swap = await r.guard()
    expect(swap.code).toBe(1)
    expect(swap.err).toContain('refused: demo block: the plan was deleted')
    r.git('commit', '-q', '-m', 'docs(plan): swap', '--no-verify')
    expect((await r.guard('--range', 'HEAD~1..HEAD')).err).toContain('refused: demo block: the plan was deleted')
    r.git('reset', '-q', '--hard', 'HEAD~3')

    // 2: a block over a byte-identical old body that migrate refuses fails closed.
    const OLD = '.monows/plans/active/old.md'
    const body = oldPlan('normal', [ENTRY.replace('bun test', 'test -f README.md')])
    r.plan(body, OLD)
    r.git('commit', '-q', '-m', 'docs(plan): old shape')
    r.plan(planText('lane: tiny', 'base: ' + SHA + ' rc=0', 'phase: build', 'p: build 1 output\ttest -f README.md', 'close: ' + SHA2).replace(/# demo\n$/, '') + body, OLD)
    const unmig = await r.guard()
    expect(unmig.code).toBe(1)
    expect(unmig.err).toContain('refused: old block: a block was added over an old-shape plan that zhrn plan migrate refuses')
    expect(unmig.err).toContain('then zhrn plan migrate --plan old')
  })

  test('usage errors exit 2 and a git failure exits 3', async () => {
    const r = repo()
    expect((await r.guard('--range', 'nodots')).code).toBe(2)
    expect((await r.guard('--bogus')).code).toBe(2)
    expect((await r.guard('--trailer', 'check')).code).toBe(2)
    const bad = await r.guard('--range', 'nope..HEAD')
    expect(bad.code).toBe(3)
    expect(bad.err).toStartWith('error: zhrn plan guard: git diff')
  })

  test('--trailer prepare adds the trailer from the staged block and check enforces it', async () => {
    const r = repo()
    r.plan(planText(...HEAD, ...OKP))
    const msg = join(r.dir, 'MSG')
    writeFileSync(msg, 'docs(plan): new\n')
    expect((await r.guard('--trailer', 'check', msg)).err).toContain('refused: trailer: missing "Plan: demo phase: build"')
    expect((await r.guard('--trailer', 'prepare', msg)).code).toBe(0)
    expect(readFileSync(msg, 'utf8')).toBe('docs(plan): new\n\nPlan: demo phase: build\n')
    expect((await r.guard('--trailer', 'check', msg)).code).toBe(0)
    writeFileSync(msg, 'docs(plan): new\n\nPlan: demo phase: ship\n')
    const wrong = await r.guard('--trailer', 'check', msg)
    expect(wrong.code).toBe(1)
    expect(wrong.err).toContain('does not match the staged block')
  })
})

describe('R7 proof policy', () => {
  const WP = 'zhrn check formal --expect pass -- true'
  const WV = 'zhrn check formal --expect violation --violation-exit 1 -- false'

  const DOMAIN: PolicyDomain = { name: 'core', globs: ['src/**'], class: 'model', checks: [WP, WV] }

  test('wrapperExpects reads the command word and flags as text, never runs them', () => {
    const at = (c: string): string[] => [...wrapperExpects(c)].sort()
    expect(at(WP)).toEqual(['pass'])
    expect(at(WV)).toEqual(['violation'])
    expect(at('zhrn check formal -- true')).toEqual([])
    expect(at("zhrn check formal --expect violation --violation-match 'a|b;c' -t 30 -- sh -c 'exit 1'")).toEqual(['violation'])
    expect(at('cd cli && bun src/cli.ts check formal --expect pass -- true && ' + WV)).toEqual(['pass', 'violation'])
    expect(at('zhrn check formal --expect violation -- false')).toEqual([])
    expect(at('zhrn check formal --expect violation --violation-exit 127 -- false')).toEqual([])
    expect(at('zhrn check formal --expect pass --expect violation --violation-exit 1 -- x')).toEqual([])
    expect(at('echo zhrn check formal --expect pass -- true')).toEqual([])
    expect(at('true -- zhrn check formal --expect pass -- true')).toEqual([])
    expect(at('zhrn check formal --expect pass')).toEqual([])
    expect(at('$(zhrn check formal --expect pass -- true)')).toEqual([])
    // a chain that lets the wrapper's exit status go unseen never counts
    for (const thrown of [WV + ' || true', WV + '; true', WV + ' | cat', WV + ' &', 'true || ' + WV, WV + '\ntrue']) {
      expect(at(thrown)).toEqual([])
    }
    expect(at('cd x && ' + WV + ' && true')).toEqual(['violation'])
  })

  test('checkOldShape: an unmigrated entry the policy binds is refused with migrate as the next step', () => {
    const out = checkOldShape(oldPlan('normal', []), oldPlan('normal', [ENTRY]), probe({ proofPolicy: () => [DOMAIN] }).env)
    expect(out).toHaveLength(1)
    expect(out[0]!.rule).toContain('POLICY: changed paths match ' + POLICY_FILE + ' domain core; the proof set lacks class model')
    expect(out[0]!.next).toBe('zhrn plan migrate --plan demo')
  })

  test('checkOldShape: the policy binds a plan with no lane line, or an unknown lane, and runs no proof', () => {
    const noLane = (v: string[]): string => oldPlan('normal', v).replace('lane: normal\n', '')
    for (const [before, after] of [[noLane([]), noLane([ENTRY])], [oldPlan('bogus', []), oldPlan('bogus', [ENTRY])]] as const) {
      const p = probe({ proofPolicy: () => [DOMAIN] })
      const out = checkOldShape(before, after, p.env)
      expect(out).toHaveLength(1)
      expect(out[0]!.rule).toContain('POLICY: changed paths match ' + POLICY_FILE + ' domain core; the proof set lacks class model')
      expect(out[0]!.next).toBe('zhrn plan migrate --plan demo')
      expect(p.ran).toEqual([])
    }
  })

  test('checkBlock refuses an approvable gate the policy binds, names what is missing, and passes the full pair', () => {
    const hp = hash('output,unit', 'bun test')
    const v = 'v: build 1 APPROVED gate same-session m ' + SHA + ' ' + hp
    const need = probe({ proofPolicy: () => [DOMAIN] })
    const out = rules(block(...HEAD, ...P), block(...HEAD, ...P, v), need)
    expect(out).toHaveLength(1)
    expect(out[0]).toContain('POLICY: changed paths match ' + POLICY_FILE + ' domain core; the proof set lacks class model')
    expect(out[0]).toContain("lacks the check '" + WP + "'")
    expect(out[0]).toContain("lacks the check '" + WV + "'")
    expect(need.ran).toEqual([])
    const full = ['p: build 1 output,unit,model\t' + WP + '\t' + WV, 'p: ship 1 output,unit\tbun test']
    const vf = 'v: build 1 APPROVED gate same-session m ' + SHA + ' ' + hash('output,unit,model', WP, WV)
    expect(rules(block(...HEAD, ...full), block(...HEAD, ...full, vf), probe({ proofPolicy: () => [DOMAIN] }))).toEqual([])
    const broken = rules(block(...HEAD, ...P), block(...HEAD, ...P, v), probe({ proofPolicy: () => 'x does not parse' }))
    expect(broken).toEqual(['demo v build 1: POLICY: x does not parse (failed closed)'])
    expect(rules(block(...HEAD, ...P), block(...HEAD, ...P, v), probe({ proofPolicy: () => [] }))).toEqual([])
    const rc = 'v: build 1 REQUEST_CHANGES gate same-session m ' + SHA + ' ' + hp
    expect(rules(block(...HEAD, ...P), block(...HEAD, ...P, rc), probe({ proofPolicy: () => [DOMAIN] }))).toEqual([])
  })

  test('checkBlock: another wrapper pair never stands in for the domain checks; next is an amend that passes', () => {
    const own = [WP.replace('-- true', "-- sh -c 'test -f a'"), WV]
    const env = { proofPolicy: () => [{ ...DOMAIN, checks: own }] }
    const gate = (proofs: string[]): [Block, Block] => {
      const lines = [...HEAD, 'p: build 1 output,unit,model\t' + proofs.join('\t'), P[1]!]
      return [block(...lines), block(...lines, 'v: build 1 APPROVED gate same-session m ' + SHA + ' ' + hash('output,unit,model', ...proofs))]
    }
    const p = probe(env)
    const [old, next] = gate([WP, WV])
    const out = checkBlock(old, next, p.env)
    expect(out).toHaveLength(1)
    expect(out[0]!.rule).toEndWith("the proof set lacks the check 'zhrn check formal --expect pass -- sh -c '\\''test -f a'\\'''")
    expect(p.ran).toEqual([])
    const words = Bun.spawnSync(['sh', '-c', 'printf "%s\\n" ' + out[0]!.next.slice('zhrn plan amend '.length)]).stdout.toString().trimEnd().split('\n')
    expect(words).toEqual(['build', '--classes', 'output,unit,model', '--proof', WP, '--proof', WV, '--proof', own[0]!])
    expect(rules(...gate([WP, WV, own[0]!]), probe(env))).toEqual([])
  })

  test('raiseLane: the policy file raises to high-risk even when an exempt glob matches it', () => {
    expect(raiseLane('normal', [POLICY_FILE], [POLICY_FILE], ['.monows/**'])).toBe('high-risk')
  })

  test('runGuard: a staged policy weakening needs the owner line; the gate path stays within two git spawns', async () => {
    const r = repo()
    const LOG = '\n## Log\n- 2026-12-18T00:00:00Z — build — start — seed\n'
    const owner = '- 2026-12-18T00:01:00Z — build — decision — owner 2026-12-18: approve removing core glob src/** from ' + POLICY_FILE + '\n'
    const policy = (text: string): void => {
      mkdirSync(join(r.dir, '.monows'), { recursive: true })
      writeFileSync(join(r.dir, POLICY_FILE), text)
      r.git('add', POLICY_FILE)
    }
    const OKP = ['p: build 1 output,unit\ttest -f README.md', 'p: ship 1 output,unit\ttest -f README.md']
    policy(JSON.stringify({ version: 2, domains: [{ ...DOMAIN, globs: ['src/**', 'lib/**'] }] }))
    r.plan(planText(...HEAD, ...OKP) + LOG)
    r.git('commit', '-q', '-m', 'docs: seed')
    r.git('update-ref', 'refs/remotes/origin/master', 'HEAD')
    policy(JSON.stringify({ version: 2, domains: [{ ...DOMAIN, globs: ['lib/**'] }] }))
    const bare = await r.guard('--staged')
    expect(bare.code).toBe(1)
    expect(bare.err).toContain('refused: ' + POLICY_FILE + ': POLICY WEAKEN: removes core glob src/**')
    r.plan(planText(...HEAD, ...OKP) + LOG + owner)
    expect((await r.guard('--staged')).code).toBe(0)
    r.git('reset', '-q', '--hard', 'HEAD')
    const judged = r.git('rev-parse', 'HEAD')
    mkdirSync(join(r.dir, 'src'), { recursive: true })
    writeFileSync(join(r.dir, 'src/a.ts'), 'x\n')
    r.git('add', 'src/a.ts')
    r.plan(planText(...HEAD, ...OKP, 'v: build 1 APPROVED gate same-session m ' + judged + ' ' + hash('output,unit', 'test -f README.md')) + LOG)
    const gated = await r.guard('--staged')
    expect(gated.code).toBe(1)
    expect(gated.err).toContain('POLICY: changed paths match')
    r.git('reset', '-q', 'HEAD', '--', 'src/a.ts')
    const gate = await r.spawns('--staged')
    expect(gate[0]).toBe('diff --cached')
    expect(gate.length).toBeLessThanOrEqual(2)
  })
})

// ── plan pilot-fixes, phase guard (R4) ──────────────────────────────────────

describe('pilot-fixes R4: guard and wrapper gaps', () => {
  test('r7-gap: a list whose exit status is always 0 is trivial, whatever real command it runs', () => {
    // the four endings the owner named, then four lists that cannot fail and match none of them
    for (const c of ['bun test || true', 'bun test || :', 'bun test; true', 'bun test; exit 0', 'bun test; echo hi', 'bun test || exit 0', 'bun test; :', 'true || bun test', '! bun test; true', 'FOO=1 bun test; true']) {
      expect(proofIsTrivial(c), c).toBe(true)
    }
    // lists that can still fail: a command that may end the shell, set -e, a real last command, and the fallbacks
    for (const c of [
      'bun test || exit 1; true',
      'set -e; bun test; true',
      'bun test; exit',
      'exec bun test; true',
      'bun test && true',
      'true && bun test',
      'bun test | true',
      "sh -c 'bun test || true'",
      'bun test -t "a || echo b"',
      'for k in a b; do grep -q "$k" f || exit 1; done; echo ok',
      '(bun test) || true',
      'if ! bun test; then exit 1; fi; true',
      'bun test || { exit 1; }; true',
      'if bun test; then :; else exit 1; fi; echo ok',
      'function f { exit 1; }; f; true',
      'bun test || command exit 1; true',
      '! exit 1; true',
    ]) {
      expect(proofIsTrivial(c), c).toBe(false)
    }
  })

  test('r7-gap: checkBlock refuses bun test || true without running it', () => {
    const cmd = 'bun test || true'
    const lines = [...HEAD, 'p: build 1 output,unit\t' + cmd, P[1]!]
    const p = probe()
    const out = rules(block(...lines), block(...lines, 'v: build 1 APPROVED gate same-session m ' + SHA + ' ' + hash('output,unit', cmd)), p)
    expect(out).toEqual(['demo v build 1: proof cannot fail (its exit status is always 0, as after || true or ; true): ' + cmd])
    expect(p.ran).toEqual([])
  })

  test('wrapper-name: only zhrn, zhrn-dev or bun running cli.ts or zhrn*.js count as the wrapper', () => {
    const at = (c: string): string[] => [...wrapperExpects(c)].sort()
    const tail = ' check formal --expect pass -- true'
    for (const word of ['zhrn', '/usr/local/bin/zhrn', 'zhrn-dev', 'dist/zhrn-dev', 'bun src/cli.ts', 'bun run --bun dist/zhrn.js', 'bun zhrn-0.49.0.js']) {
      expect(at(word + tail), word).toEqual(['pass'])
    }
    for (const word of ['zhrn-fake', 'zhrn-guard', '/tmp/zhrn-x', 'zhrnx', 'bun x.ts']) {
      expect(at(word + tail), word).toEqual([])
    }
  })

  test('one parser: the guard counts a wrapper exactly when zhrn check formal parses its options', () => {
    const quote = (w: string): string => "'" + w.replace(/'/g, "'\\''") + "'"
    for (const argv of [
      ['--expect', 'pass', '--', 'true'],
      ['--expect', 'violation', '--violation-exit', '1', '--', 'false'],
      ['--expect', 'violation', '--violation-match', 'a|b', '-t', '30', '--', 'x'],
      ['--expect', 'violation', '--', 'false'],
      ['--expect', 'violation', '--violation-exit', '127', '--', 'x'],
      ['--expect', 'pass', '--expect', 'violation', '--violation-exit', '1', '--', 'x'],
      ['--expect', 'pass', '-h', '--', 'true'],
      ['--expect', 'pass', '-t5', '--', 'true'],
      ['--expect', 'pass', '-t', '5s', '--', 'true'],
      ['--expect', 'violation', '--violation-match', '(', '--', 'x'],
      ['--expect', 'pass', '--bogus', '--', 'true'],
      ['--expect', 'pass', '--'],
      ['--', 'true'],
    ]) {
      const parsed = formal.parseFormalArgs(argv)
      const want = parsed === null || parsed.help || parsed.expect === undefined ? [] : [parsed.expect]
      expect([...wrapperExpects('zhrn check formal ' + argv.map(quote).join(' '))], JSON.stringify(argv)).toEqual(want)
    }
    // one function, not two copies: the wrapper re-exports the guard's parser
    expect(formal.parseFormalArgs).toBe(guardModule.parseFormalArgs)
  })

  test('entryWord: a judge value follows its colon after spaces or tabs only, and the first line decides', () => {
    const full = ENTRY.replace('mode: gate', 'mode: full').replace('judge: same-session', 'judge: independent\n  - judge_model: opus\n  - judged_sha: ' + SHA)
    const answer = (entry: string): string[] => oldRules(oldPlan('normal', []), oldPlan('normal', [entry]))
    expect(answer(full)).toEqual([])
    expect(answer(full.replace('judge: ', 'judge:\t `').replace('independent', 'independent`'))).toEqual([])
    expect(answer(full.replace('judge: ', 'judge:\xa0'))).toEqual(['demo Validation build: R8: no judge: independent sub-bullet'])
    expect(answer(full.replace('judge_model: ', 'judge_model:\xa0'))).toEqual(['demo Validation build: R8: no judge_model: sub-bullet'])
    // G2: an empty first line decides, a later one with a value does not
    expect(answer(full.replace('  - judged_sha:', '  - judged_sha:\n  - judged_sha:'))).toEqual(['demo Validation build: R8: no judged_sha: sub-bullet'])
  })

  test('entryPhase: an old-shape entry names its phase on a word boundary only', () => {
    const multi = ENTRY.replace('phase `build`', 'multiphase `build`')
    const out = oldRules(oldPlan('normal', []), oldPlan('normal', [multi]), probe({ rc: 2 }))
    expect(out).toEqual(['demo Validation ' + multi.split('\n')[0]!.slice(0, 40) + ': proof exited 2: bun test'])
    const ab = ENTRY.replace('phase `build`', 'phase `ab`')
    expect(oldRules(oldPlan('normal', []), oldPlan('normal', [ab]), probe({ rc: 2 }))).toEqual(['demo Validation ab: proof exited 2: bun test'])
  })

  test('GIT_*: a proof the guard re-runs sees none of the caller\'s GIT_* variables', () => {
    const r = repo()
    const env = { ...r.env, GIT_DIR: join(r.dir, '.git'), GIT_INDEX_FILE: join(r.dir, '.git', 'index'), GIT_WORK_TREE: r.dir, GIT_ZHRN_PROBE: 'x' }
    const deps = defaultGuardDeps({ cwd: r.dir, env, stdout: () => {}, stderr: () => {} })
    const result = deps.runProof("env | grep '^GIT_' || true; ! env | grep -q '^GIT_'")
    expect(result.output).toBe('')
    expect(result.code).toBe(0)
    expect(deps.runProof('git rev-parse --show-toplevel').output.trim()).toBe(realpathSync(r.dir))
  })

  test('zhrn plan --help lists every proof class in PROOF_CLASSES order', () => {
    expect(PLAN_HELP).toContain('--classes <' + PROOF_CLASSES.join(',') + '>')
  })
})
