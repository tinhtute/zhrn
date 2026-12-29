import { afterAll, describe, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs'
import { hostname } from 'node:os'
import { join } from 'node:path'
import { executeTransaction, TransactionError } from '../../../src/transaction/plan'
import * as plan from '../../../src/transaction/plan'
import { removeTempDirs, tempDir } from '../../helpers'

afterAll(removeTempDirs)

function fixtureRoot(): string {
  return tempDir('zstack-cli-transaction-test-')
}

function sha256(content: string): string {
  return createHash('sha256').update(content).digest('hex')
}

describe('transaction filesystem core', () => {
  test('writes atomically inside the root', () => {
    const root = fixtureRoot()
    const result = executeTransaction(root, [
      { type: 'write', path: '.monows/WORKFLOW.md', content: 'managed\n', expectAbsent: true },
    ])
    expect(result.operationsApplied).toBe(1)
    expect(readFileSync(join(root, '.monows', 'WORKFLOW.md'), 'utf8')).toBe('managed\n')
  })

  test('copies and removes root-confined files', () => {
    const root = fixtureRoot()
    writeFileSync(join(root, 'source.txt'), 'payload')
    executeTransaction(root, [
      { type: 'copy', source: 'source.txt', destination: 'copied.txt', expectAbsent: true },
      { type: 'remove', path: 'source.txt', expectedSha256: sha256('payload') },
    ])
    expect(readFileSync(join(root, 'copied.txt'), 'utf8')).toBe('payload')
  })

  test('rejects root escapes before mutation', () => {
    const root = fixtureRoot()
    expect(() => executeTransaction(root, [
      { type: 'write', path: '../outside.txt', content: 'bad' },
    ])).toThrow(TransactionError)
  })

  test('rejects symlink traversal before mutation', () => {
    const root = fixtureRoot()
    const outside = tempDir('zstack-cli-transaction-outside-')
    symlinkSync(outside, join(root, 'link'), 'dir')
    expect(() => executeTransaction(root, [
      { type: 'write', path: 'link/pwned.txt', content: 'bad' },
    ])).toThrow(/symlink traversal/)
  })

  test('validates expected hashes before any mutation', () => {
    const root = fixtureRoot()
    writeFileSync(join(root, 'target.txt'), 'current')
    expect(() => executeTransaction(root, [
      { type: 'write', path: 'other.txt', content: 'must not be written' },
      { type: 'write', path: 'target.txt', content: 'replacement', expectedSha256: sha256('wrong') },
    ])).toThrow(/expected sha256/)
    expect(readFileSync(join(root, 'target.txt'), 'utf8')).toBe('current')
    expect(() => readFileSync(join(root, 'other.txt'))).toThrow()
  })

  test('rolls back earlier writes when a later mutation fails and records evidence', () => {
    const root = fixtureRoot()
    writeFileSync(join(root, 'blocked'), 'not a directory')
    expect(() => executeTransaction(root, [
      { type: 'write', path: 'first.txt', content: 'rolled back' },
      { type: 'write', path: 'blocked/child.txt', content: 'fails' },
    ])).toThrow(/recovery evidence recorded/)
    expect(() => readFileSync(join(root, 'first.txt'))).toThrow()
    const recovery = join(root, '.zhrn', 'recovery')
    const dirs = readdirSync(recovery)
    expect(dirs.length).toBe(1)
    const evidence = JSON.parse(readFileSync(join(recovery, dirs[0] as string, 'recovery.json'), 'utf8')) as { rollback: string }
    expect(evidence.rollback).toBe('complete-or-not-needed')
  })


  test('refuses a symlinked state directory before writing lock metadata', () => {
    const root = fixtureRoot()
    const outside = fixtureRoot()
    symlinkSync(outside, join(root, '.zhrn'))
    expect(() => executeTransaction(root, [{ type: 'write', path: 'target.txt', content: 'x' }])).toThrow(TransactionError)
    expect(readdirSync(outside)).toEqual([])
  })


  test('validation refusal removes a state directory created only for locking', () => {
    const root = fixtureRoot()
    const outside = join(fixtureRoot(), 'outside.txt')
    writeFileSync(outside, 'secret')
    symlinkSync(outside, join(root, 'target.txt'))
    expect(() => executeTransaction(root, [{ type: 'write', path: 'target.txt', content: 'x' }])).toThrow(TransactionError)
    expect(existsSync(join(root, '.zhrn'))).toBe(false)
  })


  test('refuses a symlinked recovery directory before staging backups', () => {
    const root = fixtureRoot()
    const outside = fixtureRoot()
    mkdirSync(join(root, '.zhrn'))
    symlinkSync(outside, join(root, '.zhrn/recovery'))
    writeFileSync(join(root, 'target.txt'), 'before')
    expect(() => executeTransaction(root, [{ type: 'write', path: 'target.txt', content: 'after' }])).toThrow(TransactionError)
    expect(readdirSync(outside)).toEqual([])
    expect(readFileSync(join(root, 'target.txt'), 'utf8')).toBe('before')
  })

  test('refuses to mutate while the repository lock is held', () => {
    const root = fixtureRoot()
    mkdirSync(join(root, '.zhrn', 'mutation.lock'), { recursive: true })
    expect(() => executeTransaction(root, [
      { type: 'write', path: 'file.txt', content: 'bad' },
    ])).toThrow(/lock is already held/)
    expect(() => readFileSync(join(root, 'file.txt'))).toThrow()
  })

  test('a successful transaction leaves no empty recovery directory', () => {
    const root = fixtureRoot()
    executeTransaction(root, [
      { type: 'write', path: 'a.txt', content: 'a\n', expectAbsent: true },
    ])
    expect(existsSync(join(root, '.zhrn', 'recovery'))).toBe(false)
  })

  test('rejects duplicate targets in one operation plan', () => {
    const root = fixtureRoot()
    expect(() => executeTransaction(root, [
      { type: 'write', path: 'same.txt', content: 'one' },
      { type: 'write', path: 'same.txt', content: 'two' },
    ])).toThrow(/both target/)
  })
})


describe('transaction lock contention between live writers', () => {
  test('a second writer fails cleanly while the first holds the lock, and the first completes', async () => {
    const root = fixtureRoot()
    const scriptDir = tempDir('zstack-cli-transaction-writer-')
    const script = join(scriptDir, 'writer.ts')
    const planModule = join(import.meta.dir, '..', '..', '..', 'src', 'transaction', 'plan.ts')
    const count = 2000
    writeFileSync(script, [
      `import { executeTransaction } from ${JSON.stringify(planModule)}`,
      `const operations = Array.from({ length: ${count} }, (_, index) => ({ type: 'write' as const, path: \`a/\${index}.txt\`, content: \`a\${index}\\n\`, expectAbsent: true }))`,
      'executeTransaction(process.argv[2] as string, operations)',
      '',
    ].join('\n'))
    const lock = join(root, '.zhrn', 'mutation.lock')
    const first = Bun.spawn([process.execPath, script, root], { stdout: 'pipe', stderr: 'pipe' })
    const deadline = Date.now() + 15000
    while (!existsSync(lock) && Date.now() < deadline) {
      // Busy-wait: the first writer is a separate process.
    }
    first.kill('SIGSTOP')
    const held = existsSync(lock)
    let secondError: unknown
    try {
      executeTransaction(root, [{ type: 'write', path: 'b.txt', content: 'second\n', expectAbsent: true }])
    } catch (error) {
      secondError = error
    }
    first.kill('SIGCONT')
    const exitCode = await first.exited
    expect(held).toBe(true)
    expect(secondError).toBeInstanceOf(TransactionError)
    expect((secondError as Error).message).toMatch(/lock is already held/)
    expect(existsSync(join(root, 'b.txt'))).toBe(false)
    expect(exitCode).toBe(0)
    const written = readdirSync(join(root, 'a'))
    expect(written.length).toBe(count)
    expect(written.filter((name) => name.startsWith('.zhrn-tmp-'))).toEqual([])
    expect(readFileSync(join(root, 'a', `${count - 1}.txt`), 'utf8')).toBe(`a${count - 1}\n`)
    expect(existsSync(lock)).toBe(false)
    expect(existsSync(join(root, '.zhrn', 'recovery'))).toBe(false)
  }, 30000)
})


const PLAN_MODULE = join(import.meta.dir, '..', '..', '..', 'src', 'transaction', 'plan.ts')

/** The pid of a child that has exited and been reaped, so no live process holds it now. */
async function deadPid(): Promise<number> {
  const child = Bun.spawn([process.execPath, '-e', ''], { stdout: 'ignore', stderr: 'ignore' })
  await child.exited
  return child.pid
}

describe('one operation per target (trailing-slash)', () => {
  test('"f" and "f/" are one target, so a plan naming both is refused and f is kept', () => {
    const root = fixtureRoot()
    writeFileSync(join(root, 'f'), 'keep')
    expect(() => executeTransaction(root, [
      { type: 'write', path: 'f', content: '1' },
      { type: 'remove', path: 'f/' },
    ])).toThrow(/both target f;/)
    expect(readFileSync(join(root, 'f'), 'utf8')).toBe('keep')
  })

  test('"d/./x" and "d//x" are one target', () => {
    const root = fixtureRoot()
    expect(() => executeTransaction(root, [
      { type: 'write', path: 'd/./x', content: '1' },
      { type: 'write', path: 'd//x', content: '2' },
    ])).toThrow(/both target/)
    expect(existsSync(join(root, 'd'))).toBe(false)
  })
})

describe('rollback removes the directories the plan created (rollback-dirs)', () => {
  test('a failed plan removes the parents a copy and a mkdir created', () => {
    const root = fixtureRoot()
    writeFileSync(join(root, 'f'), '0')
    expect(() => executeTransaction(root, [
      { type: 'copy', source: 'f', destination: 'h/i/z' },
      { type: 'mkdir', path: 'k/l' },
      { type: 'mkdir', path: 'f/q' },
    ])).toThrow(/recovery evidence recorded/)
    expect(existsSync(join(root, 'h'))).toBe(false)
    expect(existsSync(join(root, 'k'))).toBe(false)
    expect(readFileSync(join(root, 'f'), 'utf8')).toBe('0')
  })

  test('a failed plan keeps a directory that was there before, empty or not', () => {
    const root = fixtureRoot()
    writeFileSync(join(root, 'f'), '0')
    mkdirSync(join(root, 'empty'))
    mkdirSync(join(root, 'full'))
    writeFileSync(join(root, 'full', 'x'), 'x')
    expect(() => executeTransaction(root, [
      { type: 'write', path: 'empty/a/b.txt', content: '1' },
      { type: 'write', path: 'full/c/d.txt', content: '1' },
      { type: 'mkdir', path: 'empty' },
      { type: 'mkdir', path: 'f/q' },
    ])).toThrow(/recovery evidence recorded/)
    expect(readdirSync(join(root, 'empty'))).toEqual([])
    expect(readdirSync(join(root, 'full'))).toEqual(['x'])
  })

  test('a renamed directory comes back even when a later op recreated its name', () => {
    const root = fixtureRoot()
    writeFileSync(join(root, 'f'), '0')
    mkdirSync(join(root, 'd'))
    expect(() => executeTransaction(root, [
      { type: 'rename', source: 'd', destination: 's/t' },
      { type: 'write', path: 'd/x', content: '1' },
      { type: 'mkdir', path: 'f/q' },
    ])).toThrow(/recovery evidence recorded/)
    expect(readdirSync(join(root, 'd'))).toEqual([])
    expect(existsSync(join(root, 's'))).toBe(false)
  })
})

describe('a mutation lock left by a dead process (orphan-lock)', () => {
  test('a writer killed while it holds the lock does not block the next transaction', async () => {
    const root = fixtureRoot()
    const scriptDir = tempDir('zstack-cli-transaction-killed-')
    const script = join(scriptDir, 'writer.ts')
    writeFileSync(script, [
      'import { executeTransaction } from ' + JSON.stringify(PLAN_MODULE),
      "const operations = Array.from({ length: 4000 }, (_, index) => ({ type: 'write' as const, path: 'a/' + index + '.txt', content: 'a', expectAbsent: true }))",
      'executeTransaction(process.argv[2] as string, operations)',
      '',
    ].join('\n'))
    const lock = join(root, '.zhrn', 'mutation.lock')
    const first = Bun.spawn([process.execPath, script, root], { stdout: 'ignore', stderr: 'ignore' })
    const deadline = Date.now() + 15000
    // The lock is held from the moment the first file lands until the writer ends.
    while (!existsSync(join(root, 'a', '0.txt')) && Date.now() < deadline) {
      // Busy-wait: the writer is a separate process.
    }
    first.kill('SIGKILL')
    // Reaped before the retry: an unreaped child still answers kill(pid, 0).
    await first.exited
    expect(first.signalCode).toBe('SIGKILL')
    expect(existsSync(lock)).toBe(true)
    const result = executeTransaction(root, [{ type: 'write', path: 'b.txt', content: 'second\n', expectAbsent: true }])
    expect(result.operationsApplied).toBe(1)
    expect(readFileSync(join(root, 'b.txt'), 'utf8')).toBe('second\n')
    expect(existsSync(lock)).toBe(false)
  }, 30000)

  /** A lock directory holding the given entries, as another run would have left it. */
  function heldLock(root: string, entries: readonly string[]): string {
    const lock = join(root, '.zhrn', 'mutation.lock')
    mkdirSync(lock, { recursive: true })
    for (const entry of entries) writeFileSync(join(lock, entry), '')
    return lock
  }
  const ID = '11111111-2222-4333-8444-555555555555'
  const refused = (root: string) => {
    expect(() => executeTransaction(root, [{ type: 'write', path: 'file.txt', content: 'bad' }])).toThrow(/lock is already held/)
    expect(existsSync(join(root, 'file.txt'))).toBe(false)
  }

  test('the lock records the pid and the host of its holder', () => {
    const name = plan.lockOwnerName(ID, 4242, 'some-host')
    expect(name).toMatch(/^owner\.4242\.11111111-2222-4333-8444-555555555555\.[0-9a-f]{16}$/)
    expect(plan.lockOwnerName(ID, 4242, 'other-host')).not.toBe(name)
    const dir = join(fixtureRoot(), 'x.lock')
    plan.acquireLock(dir, ID)
    expect(readdirSync(dir)).toEqual([plan.lockOwnerName(ID, process.pid, hostname())])
    expect(JSON.parse(readFileSync(join(dir, readdirSync(dir)[0] as string), 'utf8'))).toMatchObject({ pid: process.pid, host: hostname(), id: ID })
    plan.releaseLock(dir, ID)
    expect(existsSync(dir)).toBe(false)
  })

  test('a dead pid on this host is taken over, and the lock is released afterwards', async () => {
    const root = fixtureRoot()
    const lock = heldLock(root, [plan.lockOwnerName(ID, await deadPid())])
    executeTransaction(root, [{ type: 'write', path: 'file.txt', content: 'ok' }])
    expect(readFileSync(join(root, 'file.txt'), 'utf8')).toBe('ok')
    expect(existsSync(lock)).toBe(false)
  })

  test('a live pid still refuses', () => {
    const root = fixtureRoot()
    const lock = heldLock(root, [plan.lockOwnerName(ID, process.ppid)])
    refused(root)
    expect(readdirSync(lock)).toEqual([plan.lockOwnerName(ID, process.ppid)])
  })

  test('the lock of this very process still refuses', () => {
    const root = fixtureRoot()
    const lock = heldLock(root, [plan.lockOwnerName(ID)])
    refused(root)
    expect(readdirSync(lock)).toEqual([plan.lockOwnerName(ID)])
  })

  test('a dead pid recorded by another host still refuses', async () => {
    const root = fixtureRoot()
    const entry = plan.lockOwnerName(ID, await deadPid(), hostname() + '-elsewhere')
    const lock = heldLock(root, [entry])
    refused(root)
    expect(readdirSync(lock)).toEqual([entry])
  })

  test('a lock that names no single well-formed owner still refuses', async () => {
    const dead = await deadPid()
    const good = plan.lockOwnerName(ID, dead)
    const cases: string[][] = [
      [],
      ['owner'],
      [good, 'owner'],
      [good, plan.lockOwnerName('99999999-2222-4333-8444-555555555555', dead)],
      [good.replace('owner.' + dead, 'owner.0')],
      [good.replace('owner.' + dead, 'owner.-' + dead)],
      [good.replace('owner.' + dead, 'owner.' + dead + 'x')],
      [good + '.extra'],
    ]
    for (const entries of cases) {
      const root = fixtureRoot()
      const lock = heldLock(root, entries)
      refused(root)
      expect(readdirSync(lock).sort()).toEqual([...entries].sort())
    }
    const root = fixtureRoot()
    mkdirSync(join(root, '.zhrn'))
    writeFileSync(join(root, '.zhrn', 'mutation.lock'), 'a file, not a lock directory')
    refused(root)
    const blocked = fixtureRoot()
    writeFileSync(join(blocked, '.zhrn'), 'a file where the state directory goes')
    refused(blocked)
  })

  test('of several contenders for one dead lock exactly one wins', async () => {
    const scriptDir = tempDir('zstack-cli-transaction-contend-')
    const script = join(scriptDir, 'contender.ts')
    writeFileSync(script, [
      "import { existsSync, writeFileSync } from 'node:fs'",
      'import { acquireLock } from ' + JSON.stringify(PLAN_MODULE),
      'const [lock, go, result, stop] = process.argv.slice(2) as [string, string, string, string]',
      'while (!existsSync(go)) {}',
      "let outcome = 'won'",
      'try {',
      '  acquireLock(lock, crypto.randomUUID())',
      '} catch (error) {',
      "  outcome = /lock is already held/.test(String(error)) ? 'held' : 'error: ' + String(error)",
      '}',
      'writeFileSync(result, outcome)',
      // A winner stays alive until every contender has answered, so its lock is never a dead one.
      "while (outcome === 'won' && !existsSync(stop)) await Bun.sleep(5)",
      '',
    ].join('\n'))
    const contenders = 8
    for (let round = 0; round < 4; round++) {
      const dir = fixtureRoot()
      const lock = join(dir, 'state', 'mutation.lock')
      mkdirSync(lock, { recursive: true })
      writeFileSync(join(lock, plan.lockOwnerName(ID, await deadPid())), '')
      const go = join(dir, 'go')
      const stop = join(dir, 'stop')
      const results = Array.from({ length: contenders }, (_, index) => join(dir, 'result-' + index))
      const children = results.map((result) => Bun.spawn([process.execPath, script, lock, go, result, stop], { stdout: 'ignore', stderr: 'ignore' }))
      await Bun.sleep(300)
      writeFileSync(go, '')
      const deadline = Date.now() + 20000
      while (!results.every((result) => existsSync(result) && readFileSync(result, 'utf8') !== '') && Date.now() < deadline) await Bun.sleep(10)
      const outcomes = results.map((result) => (existsSync(result) ? readFileSync(result, 'utf8') : 'missing'))
      writeFileSync(stop, '')
      await Promise.all(children.map((child) => child.exited))
      expect(outcomes.filter((outcome) => outcome === 'won').length).toBe(1)
      expect(outcomes.filter((outcome) => outcome === 'held').length).toBe(contenders - 1)
    }
  }, 60000)
})
