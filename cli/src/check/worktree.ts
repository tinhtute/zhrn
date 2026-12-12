// `zhrn check worktree <sha>` and `zhrn check worktree --remove <path>`: a port of
// scripts/workflow/readonly-worktree.sh. Same layout, same checks, same exit codes:
//   <sha>            creates $TMPDIR/verify-ro.XXXXXX/{tree,target,tmp}, checks <sha>
//                    out detached into tree, makes tree read-only, prints its path.
//   --remove <path>  only for a verify-ro.*/tree path that is a linked git worktree
//                    rooted exactly there: restores write access, removes the
//                    worktree and its verify-ro.* directory.
// Enforcement is filesystem permissions: a non-root process cannot write inside; root can.

import { spawnSync } from 'node:child_process'
import { lstatSync, mkdirSync, mkdtempSync, realpathSync, rmSync, statSync } from 'node:fs'
import { basename, dirname } from 'node:path'

export const WORKTREE_HELP = `Create a detached, read-only worktree at <sha> and print its path.

Usage: zhrn check worktree <sha>
       zhrn check worktree --remove <path>

<sha> creates $TMPDIR/verify-ro.XXXXXX/tree (TMPDIR defaults to /tmp), checks
<sha> out detached there and removes write permission from it. The siblings
<path>/../target and <path>/../tmp stay writable, outside the tree, for
tool-specific build output and TMPDIR.
--remove <path> undoes it: restores write access, removes the worktree and
its verify-ro.* directory. It refuses any path that is not a verify-ro.*/tree
linked git worktree rooted exactly at <path>. It does not check who made it: a
hand-made worktree in that layout is removed too, with every file beside it.
Enforcement: filesystem permissions. A non-root process cannot write inside; root can.

Exit codes: 0 done; 1 unknown commit or not a linked worktree at <path>;
2 usage error or a path outside the verify-ro.*/tree layout; a failing git or
chmod step exits with its own code.
`

const PREFIX = 'zhrn check worktree'

function run(cmd: string, args: string[], stdout: 'pipe' | 'stderr' = 'pipe'): { rc: number; out: string } {
  const r = spawnSync(cmd, args, { stdio: ['ignore', stdout === 'pipe' ? 'pipe' : 2, 'inherit'], encoding: 'utf8' })
  return { rc: r.status ?? 1, out: (r.stdout ?? '').replace(/\n$/, '') }
}

const quiet = (args: string[]): { rc: number; out: string } => {
  const r = spawnSync('git', args, { stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8' })
  return { rc: r.status ?? 1, out: (r.stdout ?? '').replace(/\n$/, '') }
}

const isSymlink = (p: string): boolean => {
  try {
    return lstatSync(p).isSymbolicLink()
  } catch {
    return false
  }
}

const isDir = (p: string): boolean => {
  try {
    return statSync(p).isDirectory()
  } catch {
    return false
  }
}

function remove(arg: string): number {
  const tree = arg.endsWith('/') ? arg.slice(0, -1) : arg
  const dir = dirname(tree)
  if (!/^verify-ro\..*\/tree$/s.test(`${basename(dir)}/${basename(tree)}`)) {
    process.stderr.write(`not a ${PREFIX} path: ${arg}\n`)
    return 2
  }
  if (!isDir(tree) || isSymlink(tree) || isSymlink(dir)) {
    process.stderr.write(`no worktree directory at: ${arg}\n`)
    return 1
  }
  // Only a linked worktree whose root is exactly this directory: checked by git before any write.
  const top = quiet(['-C', tree, 'rev-parse', '--show-toplevel'])
  const common = top.rc === 0 ? quiet(['-C', tree, 'rev-parse', '--path-format=absolute', '--git-common-dir']) : top
  const gitDir = common.rc === 0 ? quiet(['-C', tree, 'rev-parse', '--path-format=absolute', '--git-dir']) : common
  if (top.rc !== 0 || top.out !== realpathSync(tree) || common.rc !== 0 || gitDir.rc !== 0 || gitDir.out === common.out) {
    process.stderr.write(`not a linked git worktree: ${arg}\n`)
    return 1
  }
  const chmod = run('chmod', ['-R', 'u+w', dir])
  if (chmod.rc !== 0) return chmod.rc
  const gone = run('git', [`--git-dir=${common.out}`, 'worktree', 'remove', '--force', tree])
  if (gone.rc !== 0) return gone.rc
  rmSync(dir, { recursive: true, force: true })
  return 0
}

function create(ref: string): number {
  const sha = run('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`])
  if (sha.rc !== 0) {
    process.stderr.write(`unknown commit: ${ref}\n`)
    return 1
  }
  // The script's mktemp -d "${TMPDIR:-/tmp}/verify-ro.XXXXXX": the same bytes, no path normalising.
  const template = `${process.env.TMPDIR || '/tmp'}/verify-ro.`
  let dir: string
  try {
    dir = mkdtempSync(template)
  } catch (error) {
    process.stderr.write(`${PREFIX}: mkdtemp failed on ${template}XXXXXX: ${(error as Error).message}\n`)
    return 1
  }
  const add = run('git', ['worktree', 'add', '--detach', '-q', `${dir}/tree`, sha.out], 'stderr')
  if (add.rc !== 0) return add.rc
  // chmod -R, as the script does: it never follows a symlink inside the tree.
  const chmod = run('chmod', ['-R', 'a-w', `${dir}/tree`])
  if (chmod.rc !== 0) return chmod.rc
  try {
    mkdirSync(`${dir}/target`)
    mkdirSync(`${dir}/tmp`)
  } catch (error) {
    process.stderr.write(`${PREFIX}: ${(error as Error).message}\n`)
    return 1
  }
  process.stdout.write(`${dir}/tree\n`)
  return 0
}

/** `zhrn check worktree <argv>`; resolves the exit code. */
export async function runWorktree(argv: string[]): Promise<number> {
  if (argv[0] === '-h' || argv[0] === '--help') {
    process.stdout.write(WORKTREE_HELP)
    return 0
  }
  if (argv[0] === '--remove') {
    if (argv.length !== 2) {
      process.stderr.write(`usage: ${PREFIX} --remove <path>\n`)
      return 2
    }
    return remove(argv[1] as string)
  }
  if (argv.length !== 1) {
    process.stderr.write(`usage: ${PREFIX} <sha>\n`)
    return 2
  }
  return create(argv[0] as string)
}
