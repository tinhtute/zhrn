// fast-check properties of the version-bump exemption in cli/src/check/risk.ts: a
// package.json change listed as Review-exempt stays exempt exactly when it is a
// version-only bump to a strictly later semver (build metadata has no precedence).
// Each case builds a two-commit temp git repo and calls the real riskFacts in it.
// Coverage: property, sampled, real code; the reference comparator is SemVer 2.0.0 §11.

import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { array, bigInt, constant, constantFrom, oneof, option, property, stringMatching, tuple, type Arbitrary } from 'fast-check'
import type * as Risk from '../../../src/check/risk'
import type { Prop } from '../_lib/fc'

type RiskModule = Pick<typeof Risk, 'riskFacts' | 'runRisk'>

// Weighted to small numbers: a uniform generator almost never makes two versions share a core.
const num = oneof({ arbitrary: constantFrom('0', '1', '2', '9', '10'), weight: 9 }, bigInt({ min: 0n, max: 999_999_999_999_999n }).map(String))
const alnum = stringMatching(/^[0-9]*[A-Za-z-][0-9A-Za-z-]{0,3}$/)
const pre = array(oneof(num, alnum), { minLength: 1, maxLength: 3 }).map((a) => a.join('.'))
const build = array(stringMatching(/^[0-9A-Za-z-]{1,3}$/), { minLength: 1, maxLength: 2 }).map((a) => a.join('.'))
const core = tuple(num, num, num, option(pre, { nil: undefined })).map(([a, b, c, p]) => `${a}.${b}.${c}${p === undefined ? '' : `-${p}`}`)
const ver = tuple(core, option(build, { nil: undefined })).map(([c, b]) => (b === undefined ? c : `${c}+${b}`))
/** (old, new): independent, or the same precedence with other build metadata. */
export const pairArb: Arbitrary<[string, string]> = oneof(
  { arbitrary: tuple(ver, ver), weight: 2 },
  tuple(core, build, option(build, { nil: undefined })).map(([c, b1, b2]) => [`${c}+${b1}`, b2 === undefined ? c : `${c}+${b2}`] as [string, string]),
  core.chain((c) => tuple(constant(c), ver)),
).filter(([a, b]) => a !== b)

function cmpId(a: string, b: string): number {
  const [na, nb] = [/^\d+$/.test(a), /^\d+$/.test(b)]
  if (na && nb) return Math.sign(Number(BigInt(a) - BigInt(b)))
  if (na !== nb) return na ? -1 : 1
  return a < b ? -1 : a > b ? 1 : 0
}

/** SemVer 2.0.0 §11 precedence of a and b; build metadata ignored. */
export function precedence(a: string, b: string): number {
  const split = (v: string): [bigint[], string[] | null] => {
    const noBuild = v.replace(/\+.*/, '')
    const dash = noBuild.indexOf('-')
    const main = dash === -1 ? noBuild : noBuild.slice(0, dash)
    return [main.split('.').map(BigInt), dash === -1 ? null : noBuild.slice(dash + 1).split('.')]
  }
  const [[ma, pa], [mb, pb]] = [split(a), split(b)]
  for (let i = 0; i < 3; i++) if (ma[i] !== mb[i]) return (ma[i] as bigint) < (mb[i] as bigint) ? -1 : 1
  if (pa === null || pb === null) return pa === pb ? 0 : pa === null ? 1 : -1
  for (let i = 0; i < Math.min(pa.length, pb.length); i++) {
    const c = cmpId(pa[i] as string, pb[i] as string)
    if (c !== 0) return c
  }
  return Math.sign(pa.length - pb.length)
}

const pkg = (v: string, script = 'a', more = '') => `{\n  "name": "x",\n  "version": "${v}",\n${more}  "scripts": { "postinstall": "${script}" }\n}\n`
/** What else the bump changes, if anything: [script, extra line]. */
const besideArb = constantFrom<[string, string] | null>(null, null, ['b', ''], ['a', '  "main": "x",\n'])

/** riskFacts of one commit that changes package.json's version from a to b and `beside`, package.json Always-review and Review-exempt. */
function exempt(m: RiskModule, a: string, b: string, beside: [string, string] | null): boolean {
  const root = mkdtempSync(join(tmpdir(), 'zstack-cli-formal-risk-'))
  const cwd = process.cwd()
  const git = (...args: string[]) => execFileSync('git', ['-C', root, '-c', 'user.email=f@example.com', '-c', 'user.name=f', '-c', 'commit.gpgsign=false', ...args], { stdio: 'pipe' })
  try {
    git('init', '-q')
    writeFileSync(join(root, 'AGENTS.md'), '- Always-review paths: package.json\n- Review-exempt paths: package.json\n')
    writeFileSync(join(root, 'package.json'), pkg(a))
    git('add', '.')
    git('commit', '-qm', 'a')
    writeFileSync(join(root, 'package.json'), pkg(b, ...(beside ?? [])))
    git('commit', '-qam', 'b')
    process.chdir(root)
    const facts = JSON.parse(m.riskFacts('HEAD~1', 'HEAD')) as { always_review_hits: string[]; manifest_or_lockfile_touched: boolean }
    return facts.always_review_hits.length === 0 && !facts.manifest_or_lockfile_touched
  } finally {
    process.chdir(cwd)
    rmSync(root, { recursive: true, force: true })
  }
}

/** runRisk of one commit under an AGENTS.md whose `list` holds `glob`: its exit code and what it printed. */
function refusal(m: RiskModule, list: string, glob: string): [code: number, printed: string] {
  const root = mkdtempSync(join(tmpdir(), 'zstack-cli-formal-risk-'))
  const cwd = process.cwd()
  const git = (...args: string[]) => execFileSync('git', ['-C', root, '-c', 'user.email=f@example.com', '-c', 'user.name=f', '-c', 'commit.gpgsign=false', ...args], { stdio: 'pipe' })
  const [out, err] = [process.stdout.write, process.stderr.write]
  let printed = ''
  try {
    git('init', '-q')
    writeFileSync(join(root, 'AGENTS.md'), `- ${list} paths: ${glob}\n`)
    writeFileSync(join(root, 'f'), 'a\n')
    git('add', '.')
    git('commit', '-qm', 'a')
    writeFileSync(join(root, 'f'), 'b\n')
    git('commit', '-qam', 'b')
    process.chdir(root)
    process.stderr.write = (() => true) as typeof process.stderr.write
    process.stdout.write = ((text: string) => ((printed += text), true)) as typeof process.stdout.write
    return [m.runRisk('HEAD~1', 'HEAD'), printed]
  } finally {
    process.stdout.write = out
    process.stderr.write = err
    process.chdir(cwd)
    rmSync(root, { recursive: true, force: true })
  }
}

export function riskProps(m: RiskModule): Record<string, Prop> {
  return {
    // A glob the matcher refuses is a usage/config error: exit 2, the documented code, never 3, and no facts.
    refusedGlobExits2: property(constantFrom('Always-review', 'Review-exempt'), constantFrom('[[=a=]]', '[[:nope:]]'), (list, glob) => {
      const [code, printed] = refusal(m, list, glob)
      return code === 2 && printed === ''
    }),
    // Exempt iff the new version has strictly higher precedence than the old one and nothing else changes.
    exemptIffUp: property(pairArb, besideArb, ([a, b], beside) => exempt(m, a, b, beside) === (precedence(a, b) < 0 && beside === null)),
    // Not vacuous (generator only, no git): each batch of 40 holds a bump up alone and beside another
    // change, one down, and a build-only change.
    nonVacuous: property(array(tuple(pairArb, besideArb), { minLength: 40, maxLength: 40 }), (batch) => {
      const c = batch.map(([[a, b], beside]) => `${precedence(a, b)} ${beside === null}`)
      return ['-1 true', '-1 false', '1 true', '0 true'].every((x) => c.includes(x))
    }),
  }
}
