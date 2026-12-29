import { describe, expect, test } from 'bun:test'
import { GLOB_STEP_BUDGET, GlobError, globMatches, pathLists, tokenize } from '../../../src/paths'
import { raiseLane, reviewGlobs } from '../../../src/plan/guard'

describe('tokenize', () => {
  test('strips backticks', () => {
    expect(tokenize('`scripts/ci/**`, `.github/**`')).toEqual(['scripts/ci/**', '.github/**'])
  })

  test('a bare pair of backticks yields no glob', () => {
    expect(tokenize('a, ``, b')).toEqual(['a', 'b'])
  })

  test('splits on commas only and trims, so a glob may hold a space (as the retired risk-facts script)', () => {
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

  test('`[..]` is a bash class, `[!..]` and `[^..]` negate it, ranges work (as the retired risk-facts script)', () => {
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

  // Expected values are bash 5.3 `[[ $s == $p ]]` under LC_ALL=en_US.UTF-8: rerun them there before editing a row.
  const BASH: [string, string, boolean][] = [
    ["[[:alpha:]]x", "ax", true],
    ["[[:alpha:]]x", "1x", false],
    ["[[:digit:]]*", "9abc", true],
    ["[[:upper:]][[:lower:]]", "Ab", true],
    ["[[:space:]]", " ", true],
    ["[[:punct:]]", "!", true],
    ["[[:word:]]", "_", true],
    ["[[:alnum:]]", "é", true],
    ["[![:digit:]]", "a", true],
    ["a[\\]]b", "a]b", true],
    ["a[\\]]b", "a\\b", false],
    ["[[.a.]]", "a", true],
    ["[[.hyphen.]]", "-", true],
    ["[[.zzz.]]", "z", false],
    ["?", "😀", true],
    ["??", "😀", false],
    ["a\\", "a\\", true],
    ["a[b", "a[b", true],
    ["a[b", "ab", false],
    ["x[z-a]y", "xby", false],
    ["dir/**", "dir/a/b.ts", true],
    ["*.md", "a/b.md", true],
    ["skills/stages/check/**", "skills/stages/check/x/y.md", true],
    ["[a-]", "-", true],
    ["[]a]", "]", true],
    ["[!]a]", "b", true],
    // Look-alikes of an extended glob: a bare group, an escaped opener, an opener inside a closed bracket.
    ["(a|b)", "(a|b)", true],
    ["(a|b)", "a", false],
    ["app/(group)/**", "app/(group)/p.ts", true],
    ["a@b", "a@b", true],
    ["a!b(c)", "a!b(c)", true],
    ["\\@(a)", "@(a)", true],
    ["\\@(a)", "a", false],
    ["@\\(a)", "@(a)", true],
    ["*\\(a)", "x(a)", true],
    ["[!(]", "a", true],
    ["[!(]", "(", false],
    ["[@(]x", "(x", true],
    ["[[:alpha:]@(]x", "@x", true],
    ["[+(]*", "+a", true],
    ["[a\\]@(]", "@", true],
    // An inverted range matches nothing, and only "[" reads an unclosed bracket as literal: no character reaches the opener.
    ["[@(a-[:digit:]b", ":b", true],
    ["[@(a-[:digit:]b", "@b", false],
    ["[b-a+-[:digit:][]@(]", "+@", true],
  ]
  test.each(BASH)('%p against %p is %p, as bash [[ == ]]', (glob, path, want) => {
    expect(globMatches(glob, path)).toBe(want)
  })

  test('a libc-dependent construct throws GlobError (macOS and glibc bash disagree there)', () => {
    for (const glob of ['[[=a=]]', 'x[[=é=]]', '[[.a.]-[.c.]]', '[a-[.zzz.]]x', '[a-\\[.c.]]', '[A-\\[.z.]]', '[[:rune:]]', '[[:bogus:]]']) {
      expect(() => globMatches(glob, 'a'), glob).toThrow(GlobError)
    }
    expect(() => globMatches('[[=a=]]', 'a')).toThrow('glob "[[=a=]]": looks like an [=c=] equivalence class, which depends on the libc collation')
  })

  test('a class above ASCII reads Unicode categories, not the platform libc', () => {
    expect(globMatches('[[:alpha:]]', 'é')).toBe(true)
    expect(globMatches('[[:digit:]]', '٣')).toBe(false) // macOS bash 5.3: true
    expect(globMatches('[[:punct:]]', '€')).toBe(true) // macOS bash 5.3: false
  })

  test('an extended glob throws GlobError naming the pattern and the opener, whatever the path', () => {
    for (const opener of ['!(', '@(', '?(', '+(', '*(']) {
      for (const glob of [`${opener}a|b)`, `src/${opener}a).ts`, `**${opener}a)`, `${opener}a`, `[${opener}a)`, `[]${opener}a)`, `[${opener}[.-.]`, `\\\\${opener}a)`]) {
        for (const path of ['', 'a', glob]) {
          expect(() => globMatches(glob, path), glob).toThrow(new GlobError(glob, `uses the extended glob "${opener}", which zstack-cli does not support; list each path as its own glob`))
        }
      }
    }
    expect(() => globMatches('src/@(a|b)', 'x')).toThrow('glob "src/@(a|b)": uses the extended glob "@(", which zstack-cli does not support; list each path as its own glob')
  })

  test('an extended glob past a bracket that closes early for some character is refused', () => {
    // A range that ends in "[" takes the "[" of "[:digit:]", so the bracket closes at the first "]".
    for (const glob of ['[+-[:digit:]@(a|b)[x]', '[aA-[:alpha:]@(b)]', 'src/[--[:alpha:]!(z)/[ab]', '[!+-[:digit:]@(a|b)[x]', '[+-[.x.@(]@(a|b)[x]', '[!([X-[:alpha:]', '[@(Z-a-[:digit:]b', '[[:punct:]@(a-[:digit:]b']) {
      for (const path of ['', 'a', '1ax']) expect(() => globMatches(glob, path), glob).toThrow('uses the extended glob "')
    }
    for (const n of [1, 100, 1000, 5000]) {
      for (const open of ['[', '[.', '[:', '[a-', '[!', '[[.a.]', '[a]', '*']) {
        expect(() => globMatches(`${open.repeat(n)}@(a)`, 'a'), `${open} x ${n}`).toThrow('uses the extended glob "@("')
      }
    }
  })

  test('a match over the step budget throws GlobError instead of hanging', () => {
    expect(GLOB_STEP_BUDGET).toBe(1_000_000)
    const t = performance.now()
    expect(() => globMatches(`*${'['.repeat(1000)}`, '['.repeat(4000))).toThrow(`over ${GLOB_STEP_BUDGET} steps to match`)
    for (const open of ['[', '[.', '[:', '[a-']) expect(globMatches(open.repeat(2500), 'a')).toBe(false)
    expect(performance.now() - t).toBeLessThan(20_000) // a hang guard, not a benchmark
  }, 30_000)

  test('a long path or a long run of brackets answers fast', () => {
    const t = performance.now()
    expect(globMatches('skills/stages/check/**', `skills/stages/check/${'x/'.repeat(5000)}`)).toBe(true)
    expect(globMatches('*a'.repeat(30), `${'a'.repeat(1000)}b`)).toBe(false)
    expect(globMatches(`[${'[.a.]'.repeat(200)}`, 'a')).toBe(false)
    expect(performance.now() - t).toBeLessThan(10_000) // a hang guard, not a benchmark
  })

  test('a reversed range matches nothing and does not throw (as bash)', () => {
    expect(globMatches('x[z-a]y', 'xby')).toBe(false)
    expect(globMatches('x[z-a]y', 'xzy')).toBe(false)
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

  test('a CRLF line is read, its \\r stripped (as the retired risk-facts script)', () => {
    expect(pathLists('- Always-review paths: a, b\r\n- High-risk paths: c\r\n')).toEqual({ 'Always-review': ['a', 'b'], 'High-risk': ['c'], 'Review-exempt': [] })
  })

  test('a mid-line \\r or U+2028 keeps the whole list (as the retired risk-facts script)', () => {
    expect(pathLists('- Always-review paths: a/**\r, b/**')['Always-review']).toEqual(['a/**', 'b/**'])
    expect(pathLists('- Always-review paths: a/**\u2028, b/**')['Always-review'].at(-1)).toBe('b/**')
  })
})

describe('guard reads Always-review through the parser', () => {
  test('guard strips backticks around Always-review globs', () => {
    expect(reviewGlobs(['- Always-review paths: `scripts/ci/**`'])).toContain('scripts/ci/**')
    expect(raiseLane('normal', ['scripts/ci/x.sh'], reviewGlobs(['- Always-review paths: `scripts/ci/**`']))).toBe('high-risk')
  })

  test('an empty High-risk line falls back to Always-review (fail closed)', () => {
    for (const hr of ['- High-risk paths:', '- High-risk paths:   ', '- High-risk paths: , ,']) {
      expect(reviewGlobs([`${hr}\n- Always-review paths: a/**`]).at(-1), hr).toBe('a/**')
    }
    expect(reviewGlobs(['- High-risk paths: __none__\n- Always-review paths: a/**']).at(-1)).toBe('__none__')
  })

  test('a libc-dependent glob in a path list makes the lane check throw, never pass', () => {
    expect(() => raiseLane('normal', ['a'], reviewGlobs(['- High-risk paths: [[=a=]]']))).toThrow(GlobError)
  })

  test('an extended glob in a path list makes the lane check throw, never pass', () => {
    expect(() => raiseLane('normal', ['a'], reviewGlobs(['- High-risk paths: src/!(a)/**']))).toThrow(GlobError)
  })

  test('guard keeps the built-in globs first, then each text in order', () => {
    const globs = reviewGlobs(['- Always-review paths: a', '- Always-review paths: b'])
    expect(globs.slice(-2)).toEqual(['a', 'b'])
    expect(globs[0]).toBe('AGENTS.md')
  })
})
