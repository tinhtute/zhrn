import { describe, expect, test } from 'bun:test'
import { globMatches, pathLists, tokenize } from '../../../src/paths'
import { raiseLane, reviewGlobs } from '../../../src/plan/guard'

describe('tokenize', () => {
  test('strips backticks', () => {
    expect(tokenize('`scripts/ci/**`, `.github/**`')).toEqual(['scripts/ci/**', '.github/**'])
  })

  test('a bare pair of backticks yields no glob', () => {
    expect(tokenize('a, ``, b')).toEqual(['a', 'b'])
  })

  test('splits on commas only and trims, so a glob may hold a space (as risk-facts.sh)', () => {
    expect(tokenize('my dir/**, b ,\tc d\t')).toEqual(['my dir/**', 'b', 'c d'])
  })

  test('strips \\r and drops empty tokens', () => {
    expect(tokenize(' a ,, b\r')).toEqual(['a', 'b'])
    expect(tokenize('a\rb')).toEqual(['ab'])
    expect(tokenize('')).toEqual([])
  })
})

describe('globMatches', () => {
  test('`*` crosses `/`', () => {
    expect(globMatches('scripts/ci/*', 'scripts/ci/a/b.sh')).toBe(true)
    expect(globMatches('*package.json', 'cli/package.json')).toBe(true)
  })

  test('`?` matches one character', () => {
    expect(globMatches('a?c', 'abc')).toBe(true)
    expect(globMatches('a?c', 'ac')).toBe(false)
  })

  test('`[..]` is a bash class, `[!..]` and `[^..]` negate it, ranges work (as risk-facts.sh)', () => {
    expect(globMatches('src/[ab].txt', 'src/a.txt')).toBe(true)
    expect(globMatches('src/[ab].txt', 'src/c.txt')).toBe(false)
    expect(globMatches('a[!bc]', 'ad')).toBe(true)
    expect(globMatches('a[^bc]', 'ab')).toBe(false)
    expect(globMatches('v[0-9]', 'v7')).toBe(true)
    expect(globMatches('a[]]', 'a]')).toBe(true)
  })

  test('an unclosed `[` and an escaped `\\*` are literal', () => {
    expect(globMatches('a[b', 'a[b')).toBe(true)
    expect(globMatches('a\\*', 'a*')).toBe(true)
    expect(globMatches('a\\*', 'ab')).toBe(false)
  })

  test('`.` is literal and the match is anchored', () => {
    expect(globMatches('a.md', 'aXmd')).toBe(false)
    expect(globMatches('a.md', 'docs/a.md')).toBe(false)
  })
})

describe('pathLists', () => {
  test('reads the Always-review key', () => {
    expect(pathLists('- Always-review paths: scripts/ci/**, .github/**')['Always-review']).toEqual(['scripts/ci/**', '.github/**'])
  })

  test('reads the High-risk key', () => {
    expect(pathLists('- High-risk paths: `cli/src/installer/**`')['High-risk']).toEqual(['cli/src/installer/**'])
  })

  test('reads the Review-exempt key', () => {
    expect(pathLists('- Review-exempt paths: cli/package.json, cli/bun.lock')['Review-exempt']).toEqual(['cli/package.json', 'cli/bun.lock'])
  })

  test('keeps the keys apart and returns empty lists for absent keys', () => {
    const lists = pathLists('# AGENTS.md\n- Always-review paths: a\n- Review-exempt paths: b\n')
    expect(lists).toEqual({ 'Always-review': ['a'], 'High-risk': [], 'Review-exempt': ['b'] })
  })

  test('collects every line of one key, in order', () => {
    expect(pathLists('- Always-review paths: a, b\ntext\n- Always-review paths: c')['Always-review']).toEqual(['a', 'b', 'c'])
  })

  test('reads a key only at column 0 with its exact case', () => {
    expect(pathLists('  - Always-review paths: a\n- always-review paths: b')['Always-review']).toEqual([])
  })

  test('a CRLF line is read, its \\r stripped (as risk-facts.sh)', () => {
    expect(pathLists('- Always-review paths: a, b\r\n- High-risk paths: c\r\n')).toEqual({ 'Always-review': ['a', 'b'], 'High-risk': ['c'], 'Review-exempt': [] })
  })
})

describe('guard reads Always-review through the parser', () => {
  test('guard strips backticks around Always-review globs', () => {
    expect(reviewGlobs(['- Always-review paths: `scripts/ci/**`'])).toContain('scripts/ci/**')
    expect(raiseLane('normal', ['scripts/ci/x.sh'], reviewGlobs(['- Always-review paths: `scripts/ci/**`']))).toBe('high-risk')
  })

  test('guard keeps the built-in globs first, then each text in order', () => {
    const globs = reviewGlobs(['- Always-review paths: a', '- Always-review paths: b'])
    expect(globs.slice(-2)).toEqual(['a', 'b'])
    expect(globs[0]).toBe('AGENTS.md')
  })
})
