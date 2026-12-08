export type BaseFromLog =
  | { ok: true; sha: string; rc: number; lines: number }
  | { ok: false; reason: 'no-log' | 'no-baseline' }
  | { ok: false; reason: 'rc-above-255'; rc: number }

const BASELINE = /\bbaseline: ([0-9a-f]{40})\b.*\brc=(\d+)\s*$/

/** Derives a plan block base from the `baseline:` decision lines of its `## Log` section. */
export function baseFromLog(text: string): BaseFromLog {
  const lines = text.split('\n')
  const start = lines.findIndex((line) => line === '## Log')
  if (start === -1) return { ok: false, reason: 'no-log' }

  const baselines: { sha: string; rc: number }[] = []
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith('## ')) break
    if (!line.startsWith('- ')) continue
    const match = BASELINE.exec(line)
    if (match?.[1] !== undefined && match[2] !== undefined) baselines.push({ sha: match[1], rc: Number(match[2]) })
  }
  const first = baselines[0]
  if (first === undefined) return { ok: false, reason: 'no-baseline' }

  const sameSha = baselines.filter((line) => line.sha === first.sha)
  const rc = sameSha.find((line) => line.rc !== 0)?.rc ?? 0
  if (rc > 255) return { ok: false, reason: 'rc-above-255', rc }
  return { ok: true, sha: first.sha, rc, lines: sameSha.length }
}
