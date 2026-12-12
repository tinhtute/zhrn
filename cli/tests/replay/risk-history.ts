// Replays the 30 real-history risk goldens (cli/tests/fixtures/check/risk-<sha8>.json)
// against this repository's own history. Not a `bun test` file: CI checks out
// shallow, so these merges are missing there. Run: bun tests/replay/risk-history.ts
// Exit 0 only when every case matches; the `hits` line is the one allowed difference.
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { FIXTURES, dropHits, replayEnv, zhrnCheckRisk } from '../unit/check/replay'

interface HistoryCase {
  base: string
  head: string
  argv: string[]
  stdout: string
  rc: number
}

const repoRoot = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: FIXTURES, encoding: 'utf8' }).stdout.trim()
const files = readdirSync(FIXTURES)
  .filter((f) => /^risk-[0-9a-f]{8}\.json$/.test(f))
  .sort()
let matched = 0
let reviewMatched = 0
for (const file of files) {
  const golden = JSON.parse(readFileSync(join(FIXTURES, file), 'utf8')) as HistoryCase
  const got = zhrnCheckRisk(golden.argv.slice(2), repoRoot, replayEnv())
  const field = (s: string) => /"always_review_hits": (.*),\n/.exec(s)?.[1]
  if (field(got.stdout) !== undefined && field(got.stdout) === field(golden.stdout)) reviewMatched++
  if (dropHits(got.stdout) === golden.stdout && got.rc === golden.rc) matched++
  else process.stdout.write(`MISMATCH ${file} rc=${got.rc}/${golden.rc}\n--- want\n${golden.stdout}--- got\n${got.stdout}${got.stderr}\n`)
}
process.stdout.write(`always_review_hits ${reviewMatched}/${files.length} equal\n`)
process.stdout.write(`${matched}/${files.length} matched\n`)
process.exit(files.length === 30 && matched === 30 ? 0 : 1)
