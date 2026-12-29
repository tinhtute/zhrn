import { existsSync, lstatSync, readFileSync, rmdirSync } from 'node:fs'
import { join } from 'node:path'
import { sha256 } from '../projection/documents'
import type { Operation } from '../transaction/plan'
import { INSTALL_COMMAND } from './consumer'
import { KIND_FILE, ORIGIN_CREATED, type OwnershipLedger } from './ownership'
import { TOOL_NAME } from './paths'

// R4: the server-side twin of the pre-push hook. `git push --no-verify` skips every hook; a pull
// request still runs this job. Install writes it only where no file exists; uninstall removes it
// only while its bytes are the ones install recorded.

export const CI_TEMPLATE_TARGET = '.github/workflows/zhrn-plan-guard.yml'

export const CI_TEMPLATE = `# zhrn-managed CI workflow template: written by \`${TOOL_NAME} install\`, removed by \`${TOOL_NAME} uninstall\` while unchanged.
# It replays \`zstack-cli plan guard --range\` over the pull-request range, so a push made with
# --no-verify is still guarded. The guard re-runs the proofs the plans cite: add the setup
# steps those proofs need before the last step. An edited copy is kept on uninstall.
name: zstack-cli plan guard

on:
  pull_request:

permissions:
  contents: read

jobs:
  plan-guard:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          fetch-depth: 0

      - name: Install zstack-cli
        env:
          GH_TOKEN: \${{ github.token }}
        run: |
          ${INSTALL_COMMAND}
          echo "$HOME/.local/bin" >>"$GITHUB_PATH"

      - name: Guard the pull-request range
        env:
          PR_BASE: \${{ github.event.pull_request.base.sha }}
          PR_HEAD: \${{ github.event.pull_request.head.sha }}
        run: |
          # The fork point, as the pre-push hook uses: the base tip would count its later plans as deleted.
          base=$(git merge-base "$PR_BASE" "$PR_HEAD")
          zstack-cli plan guard --range "$base..$PR_HEAD"
`

const TEMPLATE_HASH = sha256(CI_TEMPLATE)

function current(root: string): Uint8Array | undefined {
  const path = join(root, CI_TEMPLATE_TARGET)
  return existsSync(path) && lstatSync(path).isFile() ? readFileSync(path) : undefined
}

function present(root: string): boolean {
  try {
    lstatSync(join(root, CI_TEMPLATE_TARGET))
    return true
  } catch {
    return false
  }
}

/** Install: write the template where nothing exists, refresh an unchanged older copy, leave anything else untouched. */
export function ciTemplateInstallOperations(root: string, ledger: OwnershipLedger, files: Map<string, string>, mode: 'install' | 'update' = 'install'): { operations: Operation[]; output: string } {
  const bytes = current(root)
  if (!present(root)) {
    if (mode === 'update') return { operations: [], output: '' }
    ledger.set(KIND_FILE, CI_TEMPLATE_TARGET, ORIGIN_CREATED)
    files.set(CI_TEMPLATE_TARGET, TEMPLATE_HASH)
    return { operations: [{ type: 'write', path: CI_TEMPLATE_TARGET, content: CI_TEMPLATE, expectAbsent: true }], output: `installed  ${CI_TEMPLATE_TARGET}\n` }
  }
  const ours = bytes !== undefined && ledger.get(KIND_FILE, CI_TEMPLATE_TARGET) === ORIGIN_CREATED && files.get(CI_TEMPLATE_TARGET) === sha256(bytes)
  if (!ours) return { operations: [], output: `kept       ${CI_TEMPLATE_TARGET} (exists; never overwritten)\n` }
  if (sha256(bytes) === TEMPLATE_HASH) return { operations: [], output: `current    ${CI_TEMPLATE_TARGET}\n` }
  files.set(CI_TEMPLATE_TARGET, TEMPLATE_HASH)
  return { operations: [{ type: 'write', path: CI_TEMPLATE_TARGET, content: CI_TEMPLATE, expectedSha256: sha256(bytes) }], output: `updated    ${CI_TEMPLATE_TARGET}\n` }
}

export interface CiTemplateUninstall {
  readonly operations: Operation[]
  readonly output: string
  readonly removed: number
  /** Set when an edited template is kept: the reason line for the uninstall summary. */
  readonly kept?: string
}

/** Uninstall: remove the template only when install created it and its bytes are the recorded ones. */
export function ciTemplateUninstallOperations(root: string, ledger: OwnershipLedger, files: Map<string, string>): CiTemplateUninstall {
  if (ledger.get(KIND_FILE, CI_TEMPLATE_TARGET) !== ORIGIN_CREATED) return { operations: [], output: '', removed: 0 }
  const bytes = current(root)
  const forget = (): void => {
    ledger.remove(KIND_FILE, CI_TEMPLATE_TARGET)
    files.delete(CI_TEMPLATE_TARGET)
  }
  if (!present(root)) {
    forget()
    return { operations: [], output: '', removed: 0 }
  }
  if (bytes === undefined || files.get(CI_TEMPLATE_TARGET) !== sha256(bytes)) {
    return { operations: [], output: '', removed: 0, kept: 'locally modified; delete manually if intended' }
  }
  forget()
  return { operations: [{ type: 'remove', path: CI_TEMPLATE_TARGET, expectedSha256: sha256(bytes) }], output: `removed    ${CI_TEMPLATE_TARGET}\n`, removed: 1 }
}

/** After a removal: drop .github/workflows and .github when they are left empty (best effort). */
export function pruneCiTemplateDirectories(root: string): void {
  for (const dir of ['.github/workflows', '.github']) {
    try {
      if (lstatSync(join(root, dir)).isDirectory()) rmdirSync(join(root, dir))
    } catch {
      return
    }
  }
}
