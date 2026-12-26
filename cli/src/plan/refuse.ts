// Refusals of `zhrn plan` (plan zhrn-plan-state, block-verbs/T2; R6).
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

/** The first n items joined by sep, then "+k more" for the rest. */
function some(items: string[], n: number, sep: string): string {
  const shown = items.slice(0, n)
  if (items.length > n) shown.push(`+${items.length - n} more`)
  return shown.join(sep)
}

/** Print one refusal on stderr and return the refusal exit code. */
export function refuse(ctx: PlanContext, r: Refusal): number {
  ctx.stderr(formatRefusal(r))
  return EXIT.REFUSED
}

const refusal = (field: string, rule: string, next: string): Refusal => ({ field, rule, next })

/** p = ` --plan <slug>` or '' (see planFlag). */
export const REFUSALS = {
  noActivePlan: (): Refusal => refusal('plan', 'no plan in .monows/plans/active', 'zhrn plan new <slug> --lane normal --phase <name> --classes unit --proof <cmd>'),
  planAmbiguous: (active: string[]): Refusal => fit(refusal('--plan', `${active.length} plans are active (${some(active, 2, ', ')})`, `zhrn plan status --plan ${active[0] ?? '<slug>'}`)),
  planUnknown: (slug: string, active: string[]): Refusal => refusal('--plan', `no active plan ${slug}`, active.length > 0 ? `zhrn plan status --plan ${active[0]}` : `zhrn plan new ${slug} --lane normal --phase <name> --classes unit --proof <cmd>`),
  planExists: (slug: string): Refusal => refusal('slug', `plan ${slug} already exists`, `zhrn plan status --plan ${slug}`),
  blockAbsent: (p: string): Refusal => refusal('zhrn-plan', 'plan has no block (old shape)', `zhrn plan migrate${p}`),
  // Stashing works whether the plan is tracked or not: back to HEAD, or out of the tree.
  // path: relative to the cwd, as git reads a pathspec.
  blockMalformed: (field: string, line: number, rule: string, path: string): Refusal => fit({
      field,
      rule: `line ${line}: ${rule}`,
      next: `git stash push -u -- ${path}`,
    }),
  // zhrn cannot update itself, and the plan is not at fault: the next shows which zhrn reads it.
  blockUnsupported: (field: string, line: number, rule: string): Refusal => fit(refusal(field, `line ${line}: ${rule}`, 'zhrn --version')),
  unknownPhase: (phase: string, phases: string[], p: string): Refusal => fit(refusal('phase', `no phase ${phase} (phases: ${some(phases, 3, ',')})`, `zhrn plan status${p}`)),
  // retry: the caller's command line with the missing part filled in.
  noProofs: (phase: string, retry: string): Refusal => refusal('proof', `${phase} has no --proof`, retry),
  noClasses: (phase: string, retry: string): Refusal => refusal('proof_classes', `${phase} has no --classes`, retry),
  afterUnknown: (phase: string, dep: string, retry: string): Refusal => refusal('after', `phase ${phase} is after undeclared phase ${dep}`, retry),
  noBase: (p: string): Refusal => refusal('base', 'proofs never ran on HEAD (no base: line), gate needs one', `zhrn plan base${p}`),
  baseExists: (p: string): Refusal => refusal('base', 'the block already has a base', `zhrn plan status${p}`),
  noBaseline: (p: string): Refusal => refusal('baseline', 'no baseline: line in ## Log', `zhrn plan status${p}`),
  noLog: (p: string): Refusal => refusal('log', 'the plan has no ## Log section', `zhrn plan status${p}`),
  twoLogs: (line: number, p: string): Refusal => refusal('log', `the plan has two ## Log sections (second at line ${line})`, `zhrn plan status${p}`),
  baselineRc: (rc: number, p: string): Refusal => refusal('baseline', `derived rc=${rc} is above 255`, `zhrn plan status${p}`),
  ended: (end: EndLine, p: string): Refusal => refusal(end.kind, `plan ${END_WORD[end.kind]} at ${end.sha.slice(0, 7)}`, `zhrn plan status${p}`),
  afterNotApproved: (phase: string, dep: string, p: string): Refusal => refusal('after', `phase ${phase} needs an APPROVED v line on ${dep}`, `zhrn plan next${p}`),
  phaseBlocked: (phase: string, p: string): Refusal => refusal('verdict', `phase ${phase} is BLOCKED`, `zhrn plan unblock ${phase}${p}`),
  phaseNotBlocked: (phase: string, p: string): Refusal => refusal('verdict', `phase ${phase} is not BLOCKED`, `zhrn plan next${p}`),
  notApproved: (phase: string, p: string): Refusal => refusal('verdict', `phase ${phase} has no current APPROVED v line`, `zhrn plan next${p}`),
  staleApproval: (phase: string, p: string): Refusal => refusal('proof_hash', `phase ${phase} was amended after its APPROVED v line`, `zhrn plan next${p}`),
  highRiskClose: (phase: string, p: string): Refusal => refusal('judge', `high-risk close needs ${phase} gated full, independent`, `zhrn plan next${p}`),
  normalCloseMode: (phase: string, p: string): Refusal => refusal('mode', `close needs ${phase} gated in mode gate or full`, `zhrn plan next${p}`),
  sameProofs: (phase: string, p: string): Refusal => refusal('proof', `phase ${phase} already has this proof set`, `zhrn plan next${p}`),
  headUnresolved: (): Refusal => refusal('HEAD', 'HEAD does not resolve to a commit', 'git commit'),
  alreadyMigrated: (p: string): Refusal => refusal('block', 'the plan already has a zhrn-plan block', `zhrn plan next${p}`),
  // new on a block-less plan prepends a block and keeps the body (V-a).
  notMigratable: (field: string, rule: string, slug: string): Refusal => fit({
      field,
      rule,
      next: `zhrn plan new ${slug} --lane normal --phase <name> --classes unit --proof <cmd>`,
    }),
  afterCycle: (phase: string, retry: string): Refusal => fit(refusal('after', `after: lines form a cycle through ${phase}`, retry)),
  // target, relative to the cwd: the plan when the file is read-only, else the nearest
  // existing directory on its path (lock, temp file or plans directory not creatable).
  planUnwritable: (code: string, target: string): Refusal => fit(refusal('plan', `${code}: cannot write ${target}`, `chmod u+w ${target}`)),
  // lock: relative to the cwd. A live writer releases it within a second and a lock
  // older than staleSeconds is taken over, so the next is the same command again;
  // never a removal, which would let two writers rename over each other.
  planLocked: (lock: string, staleSeconds: number, verb: string, args: string[]): Refusal => {
    const head = `held by another writer, expires ${staleSeconds}s after its mtime:`
    const same = `zhrn plan ${verb}${args.map((a) => ` ${shellQuote(a)}`).join('')}`
    const fits = Buffer.byteLength(formatRefusal({ field: 'lock', rule: head, next: same })) <= MAX_LINE_BYTES
    return fit({ field: 'lock', rule: `${head} ${lock}`, next: fits ? same : `zhrn plan ${verb} <same arguments>` })
  },
} as const

export type RefusalName = keyof typeof REFUSALS
