// The rules of a run contract that the verbs and the guard both apply, so the two
// cannot disagree. Pure: it reads a Plan and never git or the file. Imports only
// model.ts and types.ts, so next and status can load it without the guard.
//
// Each problem is the rule part of a refusal: one line, no ";".

import { answered, changedSinceApproval, changedSinceGate, lastAnswer, mayAnswer, sinceDeploy, type Goal, type Plan } from './model'
import type { Ask } from './types'

/** A template placeholder nobody filled in, on one list item. A shell redirect pair (< in > out), two limits (<25 ms, rc>0), an arrow and a <https://host.name/...> link are not. */
const PLACEHOLDER = /<(?!=|https?:\/\/[^\s<>]*[.:][^\s<>]*>)[^\s<>](?:[^<>\n]|\n(?!\s*- ))*(?<!\s)>(?![\d=]|(?<=->)\w)/
const CODE_SPAN = /`(?:[^`\n]|\n(?!\s*- ))+`/g

/** R4, G1: the first acceptance command that no current proof set holds byte for byte; null when none, or when the plan has no contract or no phases. */
export function missingAcceptance(plan: Plan): { id: string; command: string } | null {
  if (plan.block.contract === null || plan.block.phases.length === 0) return null
  const proofs = new Set(plan.phases().flatMap(({ set }) => set?.proofs ?? []))
  for (const { id, checks } of plan.goal()?.requirements ?? []) {
    const command = checks.find((check) => !proofs.has(check))
    if (command !== undefined) return { id, command }
  }
  return null
}

/** The one Goal of the plan, or why there is none to hash. */
export function oneGoal(plan: Plan): Goal | string {
  const goal = plan.goal()
  if (goal === null) return 'the plan has no ## Goal'
  return goal.second === null ? goal : `the plan has two ## Goal sections (second at line ${goal.second})`
}

/** R2, G8, G12: why this Goal cannot be locked or confirmed by `by`; null when it can. */
export function goalProblem(plan: Plan, by: string): string | null {
  const goal = oneGoal(plan)
  if (typeof goal === 'string') return goal
  if (goal.unread !== null) return `line ${goal.unread} is not a requirement as in - R1: <text> | acceptance: ...`
  if (goal.requirements.length === 0) return 'the Goal has no requirement line R1:'
  for (const { id, checks } of goal.requirements) {
    if (checks.length === 0) return `${id} has no acceptance command in backticks`
    if (checks.some((check) => PLACEHOLDER.test(check))) return `${id} has a leftover <...> in its acceptance command`
  }
  if (PLACEHOLDER.test(goal.bytes.replace(CODE_SPAN, ''))) return 'the Goal has a leftover <...>'
  const { contract } = plan.block
  if (contract !== null && !mayAnswer(contract, 'goal', by)) return `goal is answered by ${contract.decides} or agent, not ${by}`
  if (by === 'agent' && !/^- assumptions:[^\S\n]*(?:\S|\n {2}- \S)/m.test(goal.bytes)) return 'agent needs an assumptions: line in the Goal'
  return null
}

/** The answer in effect is a yes, to the Goal as it is now, from the role that may give it; else why not. */
export function answerProblem(plan: Plan, ask: Ask): string | null {
  const last = lastAnswer(plan.block, ask)
  if (plan.block.contract === null || last?.answer !== 'yes') return `the last ${ask} answer is not a yes`
  if (!mayAnswer(plan.block.contract, ask, last.by)) return `${last.by} may not answer ${ask}`
  return answered(plan, ask) ? null : `the ${ask} yes is not for the Goal as it is now`
}

/**
 * R11: git arguments that list the paths two commits differ in, NUL-separated. Plumbing: no user setting turns on
 * rename detection, so both sides of a rename are listed. Git fails on an id that is not a commit it has.
 */
export const changedPathsArgs = (from: string, to: string): string[] =>
  ['diff-tree', '-r', '--name-only', '--ignore-submodules=none', '-z', `${from}^{commit}`, `${to}^{commit}`]

/** R5, R11, G9, G10: why this plan may not close yet; null when it may. diff as in changedSinceApproval. */
export function closeProblem(plan: Plan, slug: string, diff: (from: string, to: string) => string[] | null): string | null {
  const { contract, phases } = plan.block
  if (phases.length === 0) return 'the plan has no phases'
  if (contract === null) return null
  for (const ask of contract.until === 'live' ? (['goal', 'deploy', 'accept', 'live'] as const) : (['goal'] as const)) {
    const problem = answerProblem(plan, ask)
    if (problem !== null) return problem
  }
  const live = contract.until === 'live' ? lastAnswer(plan.block, 'live') : null
  if (live === null) return null
  if (sinceDeploy(plan.block)?.ask !== 'live') return 'no live check after the last deploy yes'
  const changed = changedSinceApproval(plan, slug, live.sha, diff)
  if (changed === null) return 'git cannot compare the live commit with the approved ones'
  if (changed.length > 0) return `${changed.length} file(s) differ between the approved and the live commit`
  const unjudged = changedSinceGate(plan, slug, live.sha, diff)
  if (unjudged === null) return 'git cannot compare the live commit with a judged one (fetch the judged commit, or gate again on the live one)'
  return unjudged.paths.length === 0 ? null : `${unjudged.paths.length} file(s) of the live commit changed after the last gate`
}
