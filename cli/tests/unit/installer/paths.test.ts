import { describe, expect, test } from 'bun:test'
import * as paths from '../../../src/installer/paths'
import * as install from '../../../src/installer/install'

describe('saved original names (legacy-name)', () => {
  test('a slash path and its underscore twin share a saved name, and the guard refuses the pair', () => {
    expect(paths.originalFileNames('a/b')).toContain('a__b.orig')
    expect(paths.originalFileNames('a_b')).toContain('a__b.orig')
    expect(() => paths.assertDistinctOriginalNames(['a/b', 'a_b'])).toThrow(/a\/b.*a_b.*a__b\.orig/)
  })

  test('the legacy name of an escaped path is refused against the new name of its slash twin', () => {
    // safePath('a/b') is a_2Fb, and legacySafePath('a_2Fb') is a_2Fb too.
    expect(() => paths.assertDistinctOriginalNames(['a/b', 'a_2Fb'])).toThrow(/a_2Fb\.orig/)
  })

  test('distinct saved names pass the guard', () => {
    expect(() => paths.assertDistinctOriginalNames(['a/b', 'c_d', 'AGENTS.md'])).not.toThrow()
  })

  test('the managed set install and update check has no collision and covers every saved original', () => {
    const managed = install.managedOriginalPaths()
    for (const path of ['.monows/WORKFLOW.md', '.monows/PROJECT.md', 'AGENTS.md', '.gitignore', '.gitattributes']) expect(managed).toContain(path)
    expect(managed.some((path) => path.startsWith('docs/playbooks/'))).toBe(true)
    expect(() => paths.assertDistinctOriginalNames(managed)).not.toThrow()
  })
})
