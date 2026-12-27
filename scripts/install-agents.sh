#!/usr/bin/env bash
# install-agents.sh — Install the harness agents (agents/*.md) for Claude Code.
# Safe to run multiple times: an identical file is left alone, a differing one
# is backed up as <name>.md.backup.<timestamp> before it is overwritten.
# Agents renamed or dropped here (LEGACY_AGENTS) are retired, never deleted: each is renamed to
# <name>.md.retired.<timestamp>. An entry that names a description is retired only when the
# file carries it; any other file of that name is the user's own and is kept.
#
# Usage:
#   bash scripts/install-agents.sh
#   bash scripts/install-agents.sh --retired   # only list the retired agents still installed; change nothing
#   CLAUDE_DIR=/some/dir bash scripts/install-agents.sh   # default: $HOME/.claude

set -euo pipefail

REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"
CLAUDE_DIR="${CLAUDE_DIR:-$HOME/.claude}"
DEST_DIR="$CLAUDE_DIR/agents"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
# <name>=<start of the harness agent's description>; empty: the name alone is enough.
LEGACY_AGENTS=(
  "mono-scout="
  "mono-worker="
  "mono-lead="
  "mono-verifier="
  "lead=Implementation delegate for a mono fanout wave"
  "sub-lead=Sub-coordinator for a mono swarm program"
  "architect=Read-only design challenger for a hard-to-reverse trade-off"
)

is_harness_agent() { # is_harness_agent <file> <marker>
  [ -z "$2" ] || grep -q "^description: $2" "$1"
}

if [ "$#" -gt 1 ] || { [ "$#" -eq 1 ] && [ "$1" != --retired ]; }; then
  echo "usage: bash scripts/install-agents.sh [--retired]" >&2
  exit 2
fi
if [ "${1:-}" = --retired ]; then
  for entry in "${LEGACY_AGENTS[@]}"; do
    legacy="$DEST_DIR/${entry%%=*}.md"
    if [ -f "$legacy" ] && is_harness_agent "$legacy" "${entry#*=}"; then echo "$legacy"; fi
  done
  exit 0
fi

mkdir -p "$DEST_DIR"
count=0
changed=0
for src in "$REPO_DIR/agents/"*.md; do
  [ -f "$src" ] || continue
  dest="$DEST_DIR/$(basename "$src")"
  count=$((count + 1))
  if [ -f "$dest" ]; then
    if cmp -s "$src" "$dest"; then
      echo "  = unchanged: $dest"
      continue
    fi
    cp "$dest" "$dest.backup.$TIMESTAMP"
    echo "  ↩ backed up: $dest -> $dest.backup.$TIMESTAMP"
  fi
  cp "$src" "$dest"
  changed=$((changed + 1))
  echo "  ✓ installed: $dest"
done

if [ "$count" -eq 0 ]; then
  echo "no agents found in $REPO_DIR/agents" >&2
  exit 1
fi

retired=0
for entry in "${LEGACY_AGENTS[@]}"; do
  legacy="$DEST_DIR/${entry%%=*}.md"
  [ -f "$legacy" ] || continue
  if ! is_harness_agent "$legacy" "${entry#*=}"; then
    echo "  · kept: $legacy (not the harness agent)"
    continue
  fi
  mv "$legacy" "$legacy.retired.$TIMESTAMP"
  retired=$((retired + 1))
  echo "  ⊘ retired: $legacy -> $legacy.retired.$TIMESTAMP"
done

echo "✓ $count agent(s) in $DEST_DIR: $changed installed or updated, $((count - changed)) unchanged, $retired legacy retired"
