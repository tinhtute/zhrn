// Refusals of `zstack-cli plan` (plan zhrn-plan-state, block-verbs/T2; R6).
// Every refusal names the field at fault, the rule it broke and one valid next
// command, and prints as one stderr line:
//   refused: <field>: <rule>; next: <one valid command>
// Verbs build refusals only through REFUSALS, so a test can walk every one.

import { END_WORD, EXIT, type EndLine, type PlanContext, type Refusal } from './types'

/** Collapse anything that would break the one-line shape. */
function oneLine(s: string): string {
  return s.replace(/[\x00-\x1f\x7f]+/g, ' ').trim()
}

/** ` --plan <slug>` when selection needed it, else empty (R15). */
export function planFlag(slug: string | null | undefined): string {
  return slug ? ` --plan ${slug}` : ''
}

export function formatRefusal(r: Refusal): string {
  return `refused: ${oneLine(r.field)}: ${oneLine(r.rule)}; next: ${oneLine(r.next)}\n`
}

/** R3: one refusal line is at most 40 tokens, tokens = ceil(bytes/4). */
const MAX_LINE_BYTES = 160

/** Clips the rule so the printed line fits MAX_LINE_BYTES; field and next stay whole. */
function fit(r: Refusal): Refusal {
  const room = MAX_LINE_BYTES - Buffer.byteLength(formatRefusal({ ...r, rule: '' }))
  let rule = oneLine(r.rule)
  if (Buffer.byteLength(rule) <= room) return r
  while (rule.length > 0 && Buffer.byteLength(rule) + 3 > room) rule = Array.from(rule).slice(0, -1).join('')
  return { ...r, rule: `${rule.trimEnd()}...` }
}

/** One shell word: bare when it is plainly safe, else single-quoted. */
function shellQuote(s: string): string {
  return /^[A-Za-z0-9_@%+=:,./-]+$/.test(s) ? s : `'${s.replace(/'/g, "'\\''")}'`
}

/** Text from outside (a path, a ref, a command's output) as a rule can hold it: no ";", which ends the rule. */
export function plain(s: string): string {
  return oneLine(s.replace(/;/g, ','))
}

/** The first n items joined by sep, then "+k more" for the rest. */
function some(items: string[], n: number, sep: string): string {
  const shown = items.slice(0, n)
  if (items.length > n) shown.push(`+${items.length - n} more`)
  return shown.join(sep)
}

/** The command that records what a person said. It leaves the answer open: a printed yes would be one that nobody gave. */
export function askCommand(ask: 'goal' | 'deploy' | 'accept', by: string, p: string): string {
  return `zstack-cli plan answer ${ask} <yes|no> --by ${by}${ask === 'goal' ? '' : ' --sha <sha>'}${p}`
}

/** Print one refusal on stderr and return the refusal exit code. */
export function refuse(ctx: PlanContext, r: Refusal): number {
  ctx.stderr(formatRefusal(r))
  return EXIT.REFUSED
}

const refusal = (field: string, rule: string, next: string): Refusal => ({ field, rule, next })

/** p = ` --plan <slug>` or '' (see planFlag). */
export const REFUSALS = {
  noActivePlan: (): Refusal => refusal('plan', 'no plan in .monows/plans/active', 'zstack-cli plan new <slug> --lane normal --phase <name> --classes unit --proof <cmd>'),
  planAmbiguous: (active: string[]): Refusal => fit(refusal('--plan', `${active.length} plans are active (${some(active, 2, ', ')})`, `zstack-cli plan status --plan ${active[0] ?? '<slug>'}`)),
  planUnknown: (slug: string, active: string[]): Refusal => refusal('--plan', `no active plan ${slug}`, active.length > 0 ? `zstack-cli plan status --plan ${active[0]}` : `zstack-cli plan new ${slug} --lane normal --phase <name> --classes unit --proof <cmd>`),
  planExists: (slug: string): Refusal => refusal('slug', `plan ${slug} already exists`, `zstack-cli plan status --plan ${slug}`),
  blockAbsent: (p: string): Refusal => refusal('zhrn-plan', 'plan has no block (old shape)', `zstack-cli plan migrate${p}`),
  // Stashing works whether the plan is tracked or not: back to HEAD, or out of the tree.
  // path: relative to the cwd, as git reads a pathspec.
  blockMalformed: (field: string, line: number, rule: string, path: string): Refusal => fit({
      field,
      rule: `line ${line}: ${rule}`,
      next: `git stash push -u -- ${path}`,
    }),
  // zstack-cli cannot update itself, and the plan is not at fault: the next shows which zstack-cli reads it.
  blockUnsupported: (field: string, line: number, rule: string): Refusal => fit(refusal(field, `line ${line}: ${rule}`, 'zstack-cli --version')),
  unknownPhase: (phase: string, phases: string[], p: string): Refusal => fit(refusal('phase', `no phase ${phase} (phases: ${some(phases, 3, ',')})`, `zstack-cli plan status${p}`)),
  // retry: the caller's command line with the missing part filled in.
  noProofs: (phase: string, retry: string): Refusal => refusal('proof', `${phase} has no --proof`, retry),
  noClasses: (phase: string, retry: string): Refusal => refusal('proof_classes', `${phase} has no --classes`, retry),
  afterUnknown: (phase: string, dep: string, retry: string): Refusal => refusal('after', `phase ${phase} is after undeclared phase ${dep}`, retry),
  noBase: (p: string): Refusal => refusal('base', 'proofs never ran on HEAD (no base: line), gate needs one', `zstack-cli plan base${p}`),
  baseExists: (p: string): Refusal => refusal('base', 'the block already has a base', `zstack-cli plan status${p}`),
  noBaseline: (p: string): Refusal => refusal('baseline', 'no baseline: line in ## Log', `zstack-cli plan status${p}`),
  noLog: (p: string): Refusal => refusal('log', 'the plan has no ## Log section', `zstack-cli plan status${p}`),
  twoLogs: (line: number, p: string): Refusal => refusal('log', `the plan has two ## Log sections (second at line ${line})`, `zstack-cli plan status${p}`),
  baselineRc: (rc: number, p: string): Refusal => refusal('baseline', `derived rc=${rc} is above 255`, `zstack-cli plan status${p}`),
  ended: (end: EndLine, p: string): Refusal => refusal(end.kind, `plan ${END_WORD[end.kind]} at ${end.sha.slice(0, 7)}`, `zstack-cli plan status${p}`),
  afterNotApproved: (phase: string, dep: string, p: string): Refusal => refusal('after', `phase ${phase} needs an APPROVED v line on ${dep}`, `zstack-cli plan next${p}`),
  phaseBlocked: (phase: string, p: string): Refusal => refusal('verdict', `phase ${phase} is BLOCKED`, `zstack-cli plan unblock ${phase}${p}`),
  ownJudge: (what: string, p: string): Refusal => refusal('--judge', `${what} needs an independent judge`, `zstack-cli plan next${p}`),
  raisedLane: (path: string, p: string): Refusal => fit(refusal('--judge', `needs an independent judge, the lane is high-risk for ${plain(path)}`, `zstack-cli plan next${p}`)),
  phaseNotBlocked: (phase: string, p: string): Refusal => refusal('verdict', `phase ${phase} is not BLOCKED`, `zstack-cli plan next${p}`),
  notApproved: (phase: string, p: string): Refusal => refusal('verdict', `phase ${phase} has no current APPROVED v line`, `zstack-cli plan next${p}`),
  staleApproval: (phase: string, p: string): Refusal => refusal('proof_hash', `phase ${phase} was amended after its APPROVED v line`, `zstack-cli plan next${p}`),
  highRiskClose: (phase: string, p: string): Refusal => refusal('judge', `high-risk close needs ${phase} gated full, independent`, `zstack-cli plan next${p}`),
  normalCloseMode: (phase: string, p: string): Refusal => refusal('mode', `close needs ${phase} gated in mode gate or full`, `zstack-cli plan next${p}`),
  sameProofs: (phase: string, p: string): Refusal => refusal('proof', `phase ${phase} already has this proof set`, `zstack-cli plan next${p}`),
  headUnresolved: (): Refusal => refusal('HEAD', 'HEAD does not resolve to a commit', 'git commit'),
  alreadyMigrated: (p: string): Refusal => refusal('block', 'the plan already has a zhrn-plan block', `zstack-cli plan next${p}`),
  // lane: given for a plan with nothing to migrate, which new turns into a draft. Any other plan is fixed by hand first.
  notMigratable: (field: string, rule: string, slug: string, lane: string | null): Refusal =>
    fit(refusal(field, rule, lane === null ? `zstack-cli plan migrate --plan ${slug}` : `zstack-cli plan new ${slug} --lane ${lane}`)),
  laneLowered: (lane: string, next: string): Refusal => refusal('--lane', `the old header of the plan counts as lane ${lane}`, next),
  afterCycle: (phase: string, retry: string): Refusal => fit(refusal('after', `after: lines form a cycle through ${phase}`, retry)),
  // ── Run contract. rule in goalUnfit and closeEarly comes from contract.ts. ──
  goalUnfit: (rule: string, p: string): Refusal => fit(refusal('Goal', rule, `zstack-cli plan next${p}`)),
  lockUsage: (field: string, rule: string, p: string): Refusal => fit(refusal(field, rule, `zstack-cli plan lock --until live --decides <role> --accepts <role> --by <role>${p}`)),
  alreadyLocked: (p: string): Refusal => refusal('contract', 'the plan is locked, until and roles do not change', `zstack-cli plan status${p}`),
  lockAfterPhases: (p: string): Refusal => refusal('contract', 'a plan that has phases cannot be locked', `zstack-cli plan status${p}`),
  notLocked: (p: string): Refusal => refusal('contract', 'the plan has no run contract', `zstack-cli plan status${p}`),
  // verb, args: the caller's command line without --confirm. A wrong hash is never
  // answered with the right one: the next shows the Goal again.
  confirmGoal: (given: string | null, hash: string, verb: string, args: string[]): Refusal => {
    const again = `zstack-cli plan ${verb}${args.map((a) => ` ${shellQuote(a)}`).join('')}`
    const make = (same: string): Refusal => given === null
      ? refusal('--confirm', 'read Goal and confirm its hash', `${same} --confirm ${hash}`)
      : refusal('--confirm', 'not the hash of the Goal, until and roles as they are now', same)
    const full = make(again)
    return fit(Buffer.byteLength(formatRefusal(full)) <= MAX_LINE_BYTES ? full : make(`zstack-cli plan ${verb} <same arguments>`))
  },
  mayNotAnswer: (ask: string, by: string, who: string, p: string): Refusal => fit(refusal('--by', `${ask} is answered by ${who}, not ${by}`, `zstack-cli plan next${p}`)),
  notAsked: (ask: string, until: string, p: string): Refusal => refusal(ask, `a run until ${until} has no ${ask} answer`, `zstack-cli plan next${p}`),
  noApproval: (ask: string, p: string): Refusal => refusal(ask, `no current yes to ${ask}`, `zstack-cli plan next${p}`),
  liveNo: (sha: string, by: string, p: string): Refusal => fit(refusal('live', `the check of ${sha.slice(0, 7)} said no`, askCommand('deploy', by, p))),
  // One deploy yes, one deploy: what the last one was used for.
  deployUsed: (used: 'deploying' | 'live', sha: string, by: string, p: string): Refusal => fit(refusal('deploy', used === 'live' ? `${sha.slice(0, 7)} was checked live on the last deploy yes` : `a deploy of ${sha.slice(0, 7)} was started on the last deploy yes`, askCommand('deploy', by, p))),
  commitUnresolved: (field: string, rev: string): Refusal => fit(refusal(field, `git cannot resolve ${plain(rev)}`, 'git fetch')),
  changedSince: (paths: string[], by: string, p: string): Refusal => fit(refusal('--sha', `changed after the approval: ${some(paths.map(plain), 2, ', ')}`, askCommand('deploy', by, p))),
  changedSinceGate: (paths: string[], phase: string, p: string): Refusal => fit(refusal('--sha', `changed after the last gate: ${some(paths.map(plain), 2, ', ')}`, `zstack-cli plan gate ${phase} --verdict <v> --mode <m> --judge <j> --judge-model <id> --sha <sha>${p}`)),
  notOnto: (ref: string, sha: string): Refusal => fit(refusal('--onto', `${plain(ref)} is not in ${sha.slice(0, 7)}, approve a commit that has it`, `git merge ${shellQuote(ref)}`)),
  versionCmd: (rule: string, p: string): Refusal => fit(refusal('--version-cmd', rule, `zstack-cli plan may-deploy --sha <sha>${p}`)),
  checkFailed: (rc: number, p: string): Refusal => refusal('live', `the check exited ${rc}, no is recorded, roll the deploy back`, `zstack-cli plan next${p}`),
  liveCrossed: (p: string): Refusal => refusal('live', 'another deploy or live answer was written during the check', `zstack-cli plan next${p}`),
  versionMoved: (p: string): Refusal => refusal('live', 'after the check another version runs, or none can be read, no is recorded', `zstack-cli plan next${p}`),
  // The Goal's command is not repeated: it can be longer than the line.
  noAcceptance: (id: string, retry: string): Refusal => fit(refusal('acceptance', `no --proof is exactly the acceptance command of ${id}`, retry)),
  closeEarly: (rule: string, p: string): Refusal => fit(refusal('contract', rule, `zstack-cli plan next${p}`)),
  laneLocked: (lane: string, p: string): Refusal => refusal('--lane', `the plan is locked in lane ${lane}`, `zstack-cli plan next${p}`),
  // target, relative to the cwd: the plan when the file is read-only, else the nearest
  // existing directory on its path (lock, temp file or plans directory not creatable).
  planUnwritable: (code: string, target: string): Refusal => fit(refusal('plan', `${code}: cannot write ${target}`, `chmod u+w ${target}`)),
  // lock: relative to the cwd. A live writer releases it within a second and a lock
  // older than staleSeconds is taken over, so the next is the same command again;
  // never a removal, which would let two writers rename over each other.
  planLocked: (lock: string, staleSeconds: number, verb: string, args: string[]): Refusal => {
    const head = `held by another writer, expires ${staleSeconds}s after its mtime:`
    const same = `zstack-cli plan ${verb}${args.map((a) => ` ${shellQuote(a)}`).join('')}`
    const fits = Buffer.byteLength(formatRefusal({ field: 'lock', rule: head, next: same })) <= MAX_LINE_BYTES
    return fit({ field: 'lock', rule: `${head} ${lock}`, next: fits ? same : `zstack-cli plan ${verb} <same arguments>` })
  },
} as const

export type RefusalName = keyof typeof REFUSALS
