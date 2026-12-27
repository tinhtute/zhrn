// The contract rules the verbs and the guard share (src/plan/contract.ts).
import { describe, expect, test } from 'bun:test'
import { closeProblem, goalProblem, missingAcceptance } from '../../../src/plan/contract'
import { readPlan, type Plan } from '../../../src/plan/model'
import { body, CHECK, GOAL, goal, latin1, planText, pHash, SHA, SHA2, wantHash } from './contract-fixture'

const SHA3 = 'c'.repeat(40)
const TICK = String.fromCharCode(96)

function plan(block: string[], lines: string[] | null = GOAL): Plan {
  const read = readPlan(planText(['lane: normal', ...block], lines === null ? '# alpha\n' : body(lines)))
  if (!read.ok) throw new Error(read.rule)
  return read.plan
}
const contract = (until = 'live'): string[] => ['until: ' + until, 'roles: owner client']
const req = (id: string, ...commands: string[]): string => '  - ' + id + ': text | acceptance: ' + commands.map((c) => TICK + c + TICK).join('; ') + ' | source: owner'

describe('missingAcceptance', () => {
  const phases = (...proofs: string[]): string[] => ['phase: build', 'phase: ship', 'p: build 1 output\ttrue', 'p: ship 1 output\t' + proofs.join('\t')]
  test('a command any phase proves is found, the first one nobody proves is named', () => {
    expect(missingAcceptance(plan([...contract(), ...phases(CHECK)]))).toBeNull()
    const more = goal(req('R2', CHECK, 'true', 'bun test'))
    expect(missingAcceptance(plan([...contract(), ...phases(CHECK)], more))).toEqual({ id: 'R2', command: 'bun test' })
    expect(missingAcceptance(plan([...contract(), ...phases(CHECK, 'bun test')], more))).toBeNull()
  })
  test('a longer proof that contains the command does not count', () => {
    expect(missingAcceptance(plan([...contract(), ...phases(CHECK + ' && true')]))).toEqual({ id: 'R1', command: CHECK })
  })
  test('only the current proof set counts', () => {
    expect(missingAcceptance(plan([...contract(), ...phases(CHECK), 'p: ship 2 output\ttrue']))).toEqual({ id: 'R1', command: CHECK })
  })
  test('without a contract or without phases there is nothing to miss', () => {
    expect(missingAcceptance(plan(phases('true')))).toBeNull()
    expect(missingAcceptance(plan(contract()))).toBeNull()
  })
})

describe('goalProblem', () => {
  const bad: [string, string[] | null, string, RegExp][] = [
    ['no Goal', null, 'owner', /no ## Goal/],
    ['a second Goal', [...GOAL, '', '## Goal', ...GOAL], 'owner', /two ## Goal sections \(second at line 13\)/],
    ['a requirement with two acceptance parts around a stray backtick', goal('  - R2: it' + TICK + 's fast | acceptance: ' + TICK + CHECK + TICK + ' and it is small | acceptance: ' + TICK + 'false' + TICK), 'owner', /^R2 has no acceptance command/],
    ['the same, wrapped', goal('  - R2: it' + TICK + 's fast | acceptance: ' + TICK + CHECK + TICK, '    and it is small | acceptance: ' + TICK + 'false' + TICK), 'owner', /^(R2 has no|line 13 is not)/],
    ['a section Requirements:', [...GOAL, '', '## Requirements:', '- R2: x'], 'owner', /two ## Goal sections/],
    ['a section Requirements (more)', [...GOAL, '', '## Requirements (more)', '- R2: x'], 'owner', /two ## Goal sections/],
    ['a section Goal 2', [...GOAL, '', '## Goal 2', '- R2: x'], 'owner', /two ## Goal sections/],
    ['a second Goal with spaces after it', [...GOAL, '', '## Goal \r', ...GOAL], 'owner', /two ## Goal sections \(second at line 13\)/],
    ['a goal in lower case', [...GOAL, '', '##  goal', ...GOAL], 'owner', /two ## Goal sections/],
    ['a section for requirements', [...GOAL, '', '## Requirements', '- R2: x'], 'owner', /two ## Goal sections/],
    ['a section that is a requirement', [...GOAL, '', '## R2: x | acceptance: ' + TICK + 'false' + TICK], 'owner', /two ## Goal sections/],
    ['no requirement', GOAL.slice(0, 3), 'owner', /no requirement/],
    ['a requirement without a command', goal('  - R2: fast | acceptance: by eye | source: owner'), 'owner', /^R2 has no acceptance command/],
    ['a command that holds the word source:', goal('  - R2: x | acceptance: `true` and `a | source: b` | source: owner'), 'owner', /^R2 has no acceptance command/],
    ['a command that holds the word acceptance:', goal('  - R2: x | acceptance: `true` and `grep acceptance: f` | source: owner'), 'owner', /^R2 has no acceptance command/],
    ['a placeholder in the text', goal('- actors: <who uses it>'), 'owner', /leftover <\.\.\.>$/],
    ['a placeholder that wraps', goal('- actors: <who', '  uses it>'), 'owner', /leftover/],
    ['a placeholder that starts with a number', goal('- actors: <1-2 sentences on who>'), 'owner', /leftover/],
    ['a placeholder that ends in an arrow', goal('- actors: <who uses it ->'), 'owner', /leftover/],
    ['a placeholder that holds an arrow', goal('- actors: <a -> b>'), 'owner', /leftover/],
    ['a placeholder before a number', goal('- actors: <who uses it> 2'), 'owner', /leftover/],
    ['a placeholder link', goal('- authority: <https://link-to-spec>'), 'owner', /leftover/],
    ['a placeholder in a command', goal(req('R2', 'curl <url>')), 'owner', /^R2 has a leftover/],
    ['agent without assumptions', GOAL, 'agent', /assumptions:/],
    ['agent with empty assumptions', goal('- assumptions:'), 'agent', /assumptions:/],
  ]
  for (const [name, lines, by, why] of bad) {
    test('refuses ' + name, () => expect(goalProblem(plan([], lines), by)).toMatch(why))
  }
  // Each holds a command that no proof set would be asked for. The fixture's Goal starts at line 8 and its R1 at line 11.
  const R2 = 'it is good | acceptance: ' + TICK + 'false' + TICK
  const lost: [string, string[], number][] = [
    ['an item without an id', goal('  - ' + R2), 12],
    ['a bold id', goal('  - **R2**: ' + R2), 12],
    ['a lower-case id', goal('  - r2: ' + R2), 12],
    ['an id with a letter', goal('  - R2a: ' + R2), 12],
    ['another bullet', goal('  * R2: ' + R2), 12],
    ['three spaces', goal('   - R2: ' + R2), 12],
    ['four spaces', goal('    - R2: ' + R2), 12],
    ['a number', goal('  1. R2: ' + R2), 12],
    ['a carriage return', goal('  - R2: ' + R2 + '\r'), 12],
    ['no bullet', goal('    R2: ' + R2), 12],
    ['a second list', goal('- requirements:', '  - R2: ' + R2), 12],
    ['a list under another key', goal('- more:', '  - R2: ' + R2), 13],
    ['a line above the keys', ['R2: ' + R2, ...GOAL], 8],
    ['no bullet, first in the list', [...GOAL.slice(0, 3), '    R2: ' + R2, GOAL[3]!], 11],
    ['no bullet and no id, first in the list', [...GOAL.slice(0, 3), '    ' + R2, GOAL[3]!], 11],
    ['text on the key', [...GOAL.slice(0, 2), '- requirements: ' + R2, GOAL[3]!], 10],
    ['a key of its own', goal('- R2: it is good, checked with ' + TICK + 'false' + TICK), 12],
    ['a typographic bullet', goal(latin1('    • it is good: ') + TICK + 'false' + TICK), 12],
    ['a typographic bullet, read as characters', goal('    • it is good: ' + TICK + 'false' + TICK), 12],
    ['words before the command', goal('- speed: fast | acceptance: run ' + TICK + 'false' + TICK + ' | source: owner'), 12],
    ['words in the id', goal('- more:', '  - R2 (speed): it is good, checked with ' + TICK + 'false' + TICK), 13],
    ['an underlined id', goal('- more:', '  - __R2__: it is good, checked with ' + TICK + 'false' + TICK), 13],
    ['an id as the value of a key', goal('- extra: R2: it is good, checked with ' + TICK + 'false' + TICK), 12],
    ['an id with a letter under another key', goal('- more:', '  - r2a: it is good, checked with ' + TICK + 'false' + TICK), 13],
    ['a wrap at the depth of an item', goal('  it is good: ' + TICK + 'false' + TICK), 12],
    ['no id under another key', goal('- more:', '  - ' + R2), 13],
    ['a numbered line', goal('    1. it is good: ' + TICK + 'false' + TICK), 12],
    ['a plus', goal('    + it is good: ' + TICK + 'false' + TICK), 12],
    ['a dash in the list', goal('    - it is good: ' + TICK + 'false' + TICK), 12],
    ['a heading', goal('### R2 ' + R2), 12],
    ['a quote', goal('    > it is good: ' + TICK + 'false' + TICK), 12],
    ['a table row', goal('    | R2 | it is good | ' + TICK + 'false' + TICK + ' |'), 12],
    ['a line at the left edge', goal('it is good: ' + TICK + 'false' + TICK), 12],
    ['a spaced acceptance :', goal('    it is good | acceptance : ' + TICK + 'false' + TICK), 12],
    ['a bold acceptance', goal('    it is good | **acceptance**: ' + TICK + 'false' + TICK), 12],
    ['a second acceptance on one line', goal('  - R2: x | acceptance: ' + TICK + 'true' + TICK + ' and ' + R2), 12],
    ['a line after an odd backtick', [...GOAL.slice(0, 3), GOAL[3]! + ' it' + TICK + 's', '    ' + R2], 12],
  ]
  for (const [name, lines, line] of lost) {
    test('refuses a requirement no reader takes: ' + name, () => expect(goalProblem(plan([], lines), 'owner')).toMatch(new RegExp('^line ' + line + ' is not a requirement')))
  }
  for (const start of ['/health answers', '**fast** too', '.env stays', '--json works', 'ở đây cũng vậy', latin1('ở đây cũng vậy'), '"quoted"', '(also here)', '| source: owner', TICK + 'code' + TICK + ' runs']) {
    test('accepts a wrapped line that starts with ' + start, () => {
      expect(goalProblem(plan([], goal('    ' + start)), 'owner')).toBeNull()
    })
  }
  test('accepts a requirement that wraps, and the word acceptance: in code', () => {
    const wraps = goal('  - R2: the ' + TICK + 'acceptance:' + TICK + ' part is read', '    | acceptance: ' + TICK + 'true' + TICK, '- note: see ' + TICK + 'acceptance:' + TICK + ' ' + TICK + 'x' + TICK, '- why: acceptance: is one part', '- authority: R2 bucket: see the storage plan')
    expect(goalProblem(plan([], wraps), 'owner')).toBeNull()
  })
  test('a limit and a link are no placeholders', () => {
    expect(goalProblem(plan([], goal('- note: p95 <25 ms and rc>0, n <= 3 and m > 1, k <=3 or m>n, a->b, p95 <200 ms on login->home, <http://localhost:3000/x>, see <https://example.com/a>')), 'owner')).toBeNull()
  })
  test('accepts a filled Goal, placeholders in code outside a command, and redirects', () => {
    expect(goalProblem(plan([]), 'owner')).toBeNull()
    expect(goalProblem(plan([], goal(req('R2', 'sort < in > out'), '- note: run ' + TICK + 'show <slug>' + TICK)), 'owner')).toBeNull()
  })
  test('agent passes once the assumptions are stated, on the line or below it', () => {
    expect(goalProblem(plan([], goal('- assumptions: none')), 'agent')).toBeNull()
    expect(goalProblem(plan([], goal('- assumptions:', '  - one shop')), 'agent')).toBeNull()
  })
  test('once locked, only the deciding role or the agent confirms', () => {
    expect(goalProblem(plan(contract()), 'owner')).toBeNull()
    expect(goalProblem(plan(contract()), 'client')).toMatch(/not client/)
  })
})

describe('closeProblem', () => {
  const same = (): string[] => []
  const a = (ask: string, seq: number, said: string, by: string, sha = SHA, hash = wantHash()): string => ['a:', ask, seq, said, by, sha, hash].join(' ')
  const GOAL_YES = a('goal', 1, 'yes', 'owner')
  const DEPLOY = a('deploy', 1, 'yes', 'owner')
  const ACCEPT = a('accept', 1, 'yes', 'client')
  const LIVE = a('live', 1, 'yes', 'agent', SHA2)
  const gate = (phase: string, sha: string): string => 'v: ' + phase + ' 1 APPROVED gate same-session m ' + sha + ' ' + pHash('output', CHECK)
  const PHASE = ['phase: build', 'p: build 1 output\t' + CHECK, gate('build', SHA)]
  const run = (...answers: string[]): Plan => plan([...contract(), ...PHASE, ...answers])
  const all = [GOAL_YES, DEPLOY, ACCEPT, LIVE]

  test('a plan without phases never closes, one without a contract needs nothing more', () => {
    expect(closeProblem(plan([]), 'alpha', same)).toMatch(/no phases/)
    expect(closeProblem(plan([...contract(), GOAL_YES]), 'alpha', same)).toMatch(/no phases/)
    expect(closeProblem(plan(PHASE), 'alpha', same)).toBeNull()
  })
  test('every answer in place closes', () => expect(closeProblem(run(...all), 'alpha', same)).toBeNull())
  for (const [i, ask] of ['goal', 'deploy', 'accept', 'live'].entries()) {
    const by = ['owner', 'owner', 'client', 'agent'][i] as string
    const others = all.filter((_, at) => at !== i)
    test('refuses without ' + ask + ', after its no, from another role and on an older Goal', () => {
      expect(closeProblem(run(...others), 'alpha', same)).toContain(ask)
      expect(closeProblem(run(...all, a(ask, 2, 'no', by)), 'alpha', same)).toContain(ask)
      expect(closeProblem(run(...others, a(ask, 1, 'yes', 'stranger')), 'alpha', same)).toBe('stranger may not answer ' + ask)
      expect(closeProblem(run(...others, a(ask, 1, 'yes', by, SHA, 'f'.repeat(12))), 'alpha', same)).toMatch(/not for the Goal as it is now/)
    })
  }
  test('the live yes has to come after the last deploy yes and after the last deploy', () => {
    const again = a('deploy', 2, 'yes', 'owner')
    const deploying = a('deploying', 1, 'yes', 'agent', SHA2)
    const why = 'no live check after the last deploy yes'
    expect(closeProblem(run(...all, again), 'alpha', same)).toBe(why)
    expect(closeProblem(run(...all, deploying), 'alpha', same)).toBe(why)
    expect(closeProblem(run(GOAL_YES, LIVE, DEPLOY, ACCEPT), 'alpha', same)).toBe(why)
    expect(closeProblem(run(GOAL_YES, DEPLOY, ACCEPT, deploying, LIVE), 'alpha', same)).toBeNull()
    expect(closeProblem(run(...all, again, a('live', 2, 'yes', 'agent', SHA2)), 'alpha', same)).toBeNull()
  })
  test('until verified, pr or merged needs only the Goal', () => {
    for (const until of ['verified', 'pr', 'merged']) {
      const yes = a('goal', 1, 'yes', 'owner', SHA, wantHash(GOAL, until))
      expect(closeProblem(plan([...contract(until), ...PHASE, yes]), 'alpha', () => null)).toBeNull()
      expect(closeProblem(plan([...contract(until), ...PHASE]), 'alpha', () => null)).toContain('goal')
    }
  })
  test('the live commit is compared with both approved ones, this plan left out', () => {
    const asked: string[] = []
    const p = run(GOAL_YES, DEPLOY, a('accept', 1, 'yes', 'client', SHA3), LIVE)
    expect(closeProblem(p, 'alpha', (from, to) => (asked.push(from + to), ['.monows/plans/active/alpha.md']))).toBeNull()
    expect(asked).toEqual([SHA + SHA2, SHA3 + SHA2, SHA + SHA2])
    expect(closeProblem(p, 'alpha', (from) => (from === SHA3 ? ['app.txt'] : []))).toMatch(/^1 file/)
    expect(closeProblem(p, 'alpha', () => null)).toMatch(/cannot compare/)
  })
  test('the live commit is code some phase was judged on, whichever line comes last', () => {
    const p = plan([...contract(), 'phase: build', 'phase: ship', 'p: build 1 output\t' + CHECK, 'p: ship 1 output\t' + CHECK, gate('build', SHA3), gate('ship', 'd'.repeat(40)), ...all])
    const changed = (since: Record<string, string[] | null>) => closeProblem(p, 'alpha', (from) => (from in since ? since[from]! : []))
    const D = 'd'.repeat(40)
    expect(changed({ [D]: ['app.txt'] })).toBeNull()
    expect(changed({ [SHA3]: ['app.txt'] })).toBeNull()
    expect(changed({ [SHA3]: null, [D]: ['.monows/plans/completed/alpha.md'] })).toBeNull()
    expect(changed({ [SHA3]: ['a', 'b'], [D]: ['app.txt'] })).toBe('1 file(s) of the live commit changed after the last gate')
    expect(changed({ [SHA3]: null, [D]: null })).toBe('git cannot compare the live commit with a judged one (fetch the judged commit, or gate again on the live one)')
  })
})
