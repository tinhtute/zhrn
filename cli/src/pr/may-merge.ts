// `zhrn pr may-merge PR --plan SLUG [--fix]`: may an agent merge this pull request without the owner's label?
//
// Four checks, all at the PR's head, and one that is missing counts as failed:
//   review         every phase of the plan is approved, one by an independent full verdict with only the plan's own file changed since
//   ci             at least one check on the PR succeeded, and none failed or still runs
//   app verify     that phase's proof set lists the class integration
//   formal checks  it also lists property, model or proof
// The plan must also ask for it: its contract runs until merged or live, on a confirmed Goal, and until live needs the
// deploy and accept yes on this commit. The plan is read at the head, not from the working tree.
// --fix: the PR of a fix that a running job needed. The owner lets it merge on review and ci alone; its plan runs until merged.
//
// Reads only. Prints the head's commit id for `gh pr merge --match-head-commit`. It cannot tell who wrote a verdict or
// an answer, and the proofs themselves are rerun by `zhrn plan guard` in the hook and in CI, not here.
//
// Exit 0 yes; 1 one `refused:` line per missing check; 2 usage.

import { answerProblem, changedPathsArgs } from '../plan/contract'
import { changedSinceApproval, readPlan, type Plan } from '../plan/model'
import { formatRefusal, plain } from '../plan/refuse'
import { takePlanFlag } from '../plan/select'
import { ACTIVE_PLANS_DIR, COMPLETED_PLANS_DIR, FULL_SHA, type Refusal } from '../plan/types'
import { ghView, oneLine, rollup } from './state'

export const MAY_MERGE_USAGE = 'usage: zhrn pr may-merge PR --plan SLUG [--fix]\n'
const FIELDS = 'number,state,isDraft,mergeable,reviewDecision,headRefOid,statusCheckRollup'

type Diff = (from: string, to: string) => string[] | null

function git(args: string[]): string | null {
  const r = Bun.spawnSync(['git', ...args], { stdout: 'pipe', stderr: 'ignore' })
  return r.exitCode === 0 ? r.stdout.toString('latin1') : null
}
const diff: Diff = (from, to) => git(changedPathsArgs(from, to))?.split('\0').filter((path) => path !== '') ?? null

/** What the plan at `head` lacks for a merge without the owner's label. */
export function planShortfall(plan: Plan, slug: string, head: string, diff: Diff, fix = false): Refusal[] {
  const { contract, records } = plan.block
  const missing: Refusal[] = []
  const lacks = (field: string, rule: string, next: string): void => void missing.push({ field, rule, next: `${next} --plan ${slug}` })
  if (records.some((r) => r.kind === 'abandon')) lacks('plan', 'it was abandoned', 'zhrn plan status')
  if (fix && contract?.until === 'live') {
    lacks('until', '--fix is for a plan that runs until merged, a deploy needs all four checks', 'zhrn plan status')
  } else if (contract?.until !== 'merged' && contract?.until !== 'live') {
    lacks('until', contract === null ? 'the plan has no run contract' : `the run goes until ${contract.until}, not to a merge`, 'ask the owner to merge, then zhrn plan status')
  } else {
    for (const ask of contract.until === 'live' ? (['goal', 'deploy', 'accept'] as const) : (['goal'] as const)) {
      const problem = answerProblem(plan, ask)
      if (problem !== null) lacks(ask, problem, 'zhrn plan next')
    }
    if (contract.until === 'live' && missing.length === 0 && changedSinceApproval(plan, slug, head, diff)?.length !== 0) {
      lacks('deploy', 'the approved commit is not this head', 'zhrn plan next')
    }
  }
  const own = [ACTIVE_PLANS_DIR, COMPLETED_PLANS_DIR].map((dir) => `${dir}/${slug}.md`)
  const judged = plan.phases().filter(({ last }) =>
    last?.mode === 'full' && last.judge === 'independent' && diff(last.judgedSha as string, head)?.every((path) => own.includes(path)) === true)
  const open = plan.phases().find(({ status }) => status !== 'done')
  if (open !== undefined) lacks('review', `phase ${open.name} is not approved (${open.status})`, 'zhrn plan status')
  else if (judged.length === 0) lacks('review', 'no independent full verdict covers this head', 'zhrn plan status')
  if (judged.length === 0 || fix) return missing
  const classes = judged.flatMap(({ set }) => set?.classes ?? [])
  if (!classes.includes('integration')) lacks('app verify', 'the judged proofs list no class integration', 'zhrn plan amend')
  if (!classes.some((c) => c === 'property' || c === 'model' || c === 'proof')) lacks('formal checks', 'the judged proofs list no class property, model or proof', 'zhrn plan amend')
  return missing
}

/** The checks counted by their latest run. A skipped or neutral one is no success, and one that has not finished is pending whatever its start time says. */
function ciOf(checks: unknown): { pass: number; fail: number; pending: number } {
  if (!Array.isArray(checks) || !checks.every((c) => typeof c === 'object' && c !== null)) return { pass: 0, fail: 0, pending: 0 }
  const { fail, pending } = rollup(checks)
  const { pass } = rollup(checks.map((c) => (c.conclusion === 'SKIPPED' || c.conclusion === 'NEUTRAL' ? { ...c, conclusion: 'FAILURE' } : c)))
  return { pass, fail, pending: Math.max(pending, checks.filter((c) => (c.status ?? 'COMPLETED') !== 'COMPLETED').length) }
}

function planAt(head: string, slug: string): Plan | string {
  for (const dir of [ACTIVE_PLANS_DIR, COMPLETED_PLANS_DIR]) {
    const text = git(['show', `${head}:${dir}/${slug}.md`])
    if (text === null) continue
    const parsed = readPlan(text)
    return parsed.ok ? parsed.plan : `the plan at ${head.slice(0, 7)} does not parse`
  }
  return `no plan ${slug} at ${head.slice(0, 7)}`
}

export async function runMayMerge(argv: string[]): Promise<number> {
  const fix = argv.includes('--fix')
  const flag = takePlanFlag(argv.filter((arg) => arg !== '--fix'))
  const [pr, ...more] = flag.ok ? flag.rest : []
  if (!flag.ok || flag.plan === null || pr === undefined || !/^[1-9]\d*$/.test(pr) || more.length > 0) {
    process.stderr.write(MAY_MERGE_USAGE)
    return 2
  }
  const refuse = (refusals: Refusal[]): number => {
    process.stderr.write(refusals.map(formatRefusal).join(''))
    return 1
  }
  const view = await ghView(pr, FIELDS)
  let data: Record<string, unknown> = {}
  let failed = view.rc === 0 ? '' : oneLine(view.stderr) || `gh exited ${view.rc}`
  try {
    if (failed === '') data = Object(JSON.parse(view.stdout))
  } catch {
    failed = 'gh printed no JSON'
  }
  const { headRefOid: head, statusCheckRollup: checks } = data
  if (failed === '' && (typeof head !== 'string' || !FULL_SHA.test(head))) failed = 'gh named no head commit'
  if (failed !== '') return refuse([{ field: 'pr', rule: plain(failed), next: `gh pr view ${pr}` }])
  const sha = head as string
  if (data['state'] !== 'OPEN' || data['isDraft'] !== false) return refuse([{ field: 'pr', rule: 'it is not open and ready for review', next: `gh pr view ${pr}` }])
  if (git(['cat-file', '-e', `${sha}^{commit}`]) === null) return refuse([{ field: 'pr', rule: `this repository does not have its head ${sha.slice(0, 7)}`, next: `git fetch origin ${sha}` }])

  const missing: Refusal[] = []
  if (data['mergeable'] !== 'MERGEABLE') missing.push({ field: 'pr', rule: 'GitHub does not call it mergeable', next: `gh pr view ${pr}` })
  if (data['reviewDecision'] === 'CHANGES_REQUESTED') missing.push({ field: 'review', rule: 'a reviewer on GitHub asked for changes', next: `gh pr view ${pr}` })
  const n = ciOf(checks)
  if (n.pass === 0 || n.fail > 0 || n.pending > 0) missing.push({ field: 'ci', rule: `${n.pass} succeeded, ${n.fail} failed, ${n.pending} pending`, next: `gh pr checks ${pr} --watch` })
  const plan = planAt(sha, flag.plan)
  if (typeof plan === 'string') missing.push({ field: 'plan', rule: plan, next: 'zhrn plan status' })
  else missing.push(...planShortfall(plan, flag.plan, sha, diff, fix))
  if (missing.length > 0) return refuse(missing)
  process.stdout.write(`${sha}\n`)
  return 0
}
