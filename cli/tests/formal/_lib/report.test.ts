import { describe, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { checkReport } from './report'

const dir = join(import.meta.dir, 'fixtures', 'report')
const read = (name: string) => readFileSync(join(dir, name), 'utf8')
const src = read('src.txt').split('\n').filter((l) => l !== '')

describe('checkReport', () => {
  test('a complete report holds', () => {
    expect(checkReport(read('pass.md'), src)).toEqual([])
  })

  test('a src file without a Triage row fails', () => {
    expect(checkReport(read('missing-row.md'), src)).toEqual(['Triage has no row for cli/src/runtime/runtimes.json'])
  })

  test('a fragment skips completeness against the src list', () => {
    expect(checkReport(read('missing-row.md'), null)).toEqual([])
  })

  test('a fits cell without its Results row fails', () => {
    expect(checkReport(read('fits-no-result.md'), src)).toEqual(['cli/src/plan/merge.ts quint fits but has no Results row'])
  })

  test('a Results row for a none cell fails', () => {
    const text = `${read('pass.md')}| \`cli/src/cli.ts\` | quint | hand model | 1s | yes | none |\n`
    expect(checkReport(text, src)).toEqual(['Results row for cli/src/cli.ts quint, whose Triage cell is none'])
  })

  test('a row for a file outside cli/src, a bad cell and a bad ci value fail', () => {
    const text = read('pass.md')
      .replace('| none: data | none: data | none: data |', '| none: data | maybe | none: data |')
      .replace('| 0.1s | yes |', '| 0.1s | sometimes |')
    expect(checkReport(text, src.slice(0, 2))).toEqual([
      'Triage cli/src/runtime/runtimes.json quint: cell must be "fits: <why>" or "none: <why>", got "maybe"',
      'Triage row for cli/src/runtime/runtimes.json, which is not under cli/src',
      'Results cli/src/plan/merge.ts fast-check: ci must be yes or local-only, got "sometimes"',
    ])
  })

  test('missing sections fail', () => {
    expect(checkReport('# empty\n', src)).toEqual(['no "## Triage" section', 'no "## Results" section'])
  })
})
