#!/usr/bin/env bash
# verify-zstack-cli e2e: build zstack-cli from this repository's cli/, drive one feature per
# area in a throwaway git repository, write evidence outside it, clean up, and
# print `evidence: <path>` as the last line. Exit 0 only when every drive matched.
#
# Safe under a pre-commit hook (GIT_DIR / GIT_INDEX_FILE exported) and from a
# read-only verify tree: it unsets git's local env vars, writes only under
# mktemp directories it creates, and never touches the repository it lives in.
# Cleanup moves the work dir to the Trash with `trash` when it exists, else rm -rf.
# VERIFY_ZHRN_EVIDENCE_BASE puts the evidence dir elsewhere (default: $TMPDIR),
# e.g. outside a verify-ro.* tree whose TMPDIR is deleted with the tree.
set -euo pipefail

# A parent git process exports GIT_* vars that would aim every git call below at
# the caller's repository; drop them all, then isolate from global/system config.
for v in $(git rev-parse --local-env-vars 2>/dev/null) GIT_INDEX_FILE GIT_DIR GIT_WORK_TREE \
  GIT_COMMON_DIR GIT_PREFIX GIT_OBJECT_DIRECTORY GIT_EDITOR GIT_REFLOG_ACTION; do
  unset "$v"
done
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 LC_ALL=C TZ=UTC
export ZHRN_DEFAULT_BRANCH=main

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd -P)
[ -f "$root/cli/src/cli.ts" ] || { echo "verify-zstack-cli: no cli/src/cli.ts under $root" >&2; exit 2; }
command -v bun >/dev/null 2>&1 || { echo "verify-zstack-cli: bun is not on PATH" >&2; exit 2; }

tmp_base=${TMPDIR:-/tmp}
tmp_base=${tmp_base%/}
ev_base=${VERIFY_ZHRN_EVIDENCE_BASE:-$tmp_base}
ev_base=${ev_base%/}
evidence=$(mktemp -d "$ev_base/verify-zstack-cli-evidence.XXXXXX")
work=$(mktemp -d "$tmp_base/verify-zstack-cli-work.XXXXXX")
repo=$work/repo
bin=$work/bin
Z=$bin/zstack-cli
ro_tree=
fails=0
n=0

cleanup() {
  local rc=$?
  set +e
  # The read-only tree refuses plain deletion; undo it with zstack-cli first.
  if [ -n "$ro_tree" ] && [ -d "$ro_tree" ]; then
    (cd "$repo" && "$Z" check worktree --remove "$ro_tree") >>"$evidence/cleanup.log" 2>&1
  fi
  chmod -R u+w "$work" 2>/dev/null
  how=removed
  if command -v trash >/dev/null 2>&1; then trash "$work" >>"$evidence/cleanup.log" 2>&1 && how="moved to Trash"; fi
  [ -e "$work" ] && rm -rf -- "$work" && how=removed
  if [ -e "$work" ]; then
    echo "FAIL cleanup: $work still exists" | tee -a "$evidence/summary.txt"
    rc=1
  else
    echo "ok   cleanup: $how $work (repo, build, XDG config, worktrees)" >>"$evidence/summary.txt"
  fi
  [ "$rc" -eq 0 ] && [ "$fails" -ne 0 ] && rc=1
  echo "rc=$rc fails=$fails" >>"$evidence/summary.txt"
  echo "evidence: $evidence"
  exit "$rc"
}
trap cleanup EXIT

log() { echo "$1" | tee -a "$evidence/summary.txt"; }
fail() { log "FAIL $1"; fails=$((fails + 1)); }

# drive <name> <expected-rc> <cmd>...: run in the throwaway repo, record cmd/out/err/rc.
drive() {
  local name=$1 want=$2 got
  shift 2
  n=$((n + 1))
  cur=$(printf '%s/%02d-%s' "$evidence" "$n" "$name")
  printf '%q ' "$@" >"$cur.cmd"
  echo >>"$cur.cmd"
  set +e
  (cd "$repo" && "$@") >"$cur.out" 2>"$cur.err"
  got=$?
  set -e
  echo "$got" >"$cur.rc"
  if [ "$got" = "$want" ]; then log "ok   $name rc=$got"; else fail "$name rc=$got want=$want (see $cur.err)"; fi
}

# expect <out|err> <fixed string>: the last drive's stdout/stderr holds the string.
expect() {
  if grep -qF -- "$2" "$cur.$1"; then log "ok     $1 has: $2"; else fail "$(basename "$cur") $1 lacks: $2"; fi
}
# reject <out|err> <fixed string>: the last drive's stdout/stderr does not hold it.
reject() {
  if grep -qF -- "$2" "$cur.$1"; then fail "$(basename "$cur") $1 holds the rejected string"; else log "ok     $1 lacks the rejected string"; fi
}

# ── Launch: build once, own XDG config, fresh repo ───────────────────────────
mkdir -p "$bin" "$repo" "$work/xdg" "$work/tmp"
export XDG_CONFIG_HOME=$work/xdg
# The installed hooks call `zstack-cli` from PATH: this build must be the one they find.
export PATH="$bin:$PATH"
# A copy, because the packages have to be installed and the tree under test may be read-only.
if ! {
  mkdir "$work/src" &&
    (cd "$root" && git ls-files -co --exclude-standard cli models.json | tar cf - -T -) | tar xf - -C "$work/src" &&
    chmod -R u+w "$work/src" && cd "$work/src/cli" &&
    bun install --frozen-lockfile && bun build src/cli.ts --outfile "$Z" --target bun && cd "$root"
} >"$evidence/00-build.log" 2>&1; then
  fail "bun build (see $evidence/00-build.log)"
  exit 1
fi
git -C "$repo" init -q -b main
git -C "$repo" config user.name verify-zstack-cli
git -C "$repo" config user.email verify-zstack-cli@example.invalid
git -C "$repo" config commit.gpgsign false
echo "# throwaway" >"$repo/README.md"
git -C "$repo" add README.md
git -C "$repo" commit -qm "chore(repo): init"

# ── Doctor: the binary under test is this build ─────────────────────────────
drive doctor-version 0 zstack-cli --version
expect out "zstack-cli version 0.0.0-dev"
drive doctor-which 0 sh -c 'command -v zstack-cli'
expect out "$Z"
drive doctor-check-help 0 zstack-cli check --help
[ "$fails" -eq 0 ] || { fail "doctor failed: not driving"; exit 1; }

# ── install / uninstall ─────────────────────────────────────────────────────
drive install 0 zstack-cli install
expect out "installed  .monows/WORKFLOW.md"
expect out "installed  .git/hooks/pre-commit (plan hook)"
drive install-files 0 test -f .monows/PROJECT.md -a -f AGENTS.md -a -x .git/hooks/pre-commit
drive uninstall 0 zstack-cli uninstall
expect out "uninstall complete"
drive uninstall-clean 0 sh -c 'test -z "$(git status --porcelain)" && test ! -e .git/hooks/pre-commit'
drive reinstall 0 zstack-cli install
drive commit-harness 0 sh -c 'git add -A && git commit -qm "chore(harness): install zstack-cli"'

# ── plan new → baseline → gate → close (plan-lifecycle, plan-baseline) ─────
plan=.monows/plans/active/demo.md
drive plan-new 0 zstack-cli plan new demo --lane normal --phase p1 --classes output,unit --proof "test -f README.md"
expect out "base: "
drive plan-new-file 0 grep -qx "$(printf 'p: p1 1 output,unit\ttest -f README.md')" "$plan"
drive plan-baseline-no-gate-cmds 2 zstack-cli plan baseline --plan demo
expect err "baseline: no gate commands found"
printf '\n## Log\n' >>"$repo/$plan"
drive plan-baseline 0 zstack-cli plan baseline --plan demo -- true 'exit 3'
drive plan-baseline-log 0 grep -c 'decision — baseline: [0-9a-f]\{40\} exit 3 rc=3$' "$plan"
expect out "1"
drive commit-plan-open 0 sh -c 'git add -A && git commit -qm "docs(plan): open demo"'
drive plan-next 0 zstack-cli plan next
expect out "next: zstack-cli plan gate p1"
drive plan-gate 0 zstack-cli plan gate p1 --verdict APPROVED --mode gate --judge same-session --judge-model verify-model
drive plan-close 0 zstack-cli plan close
drive plan-close-line 0 grep -q '^close: [0-9a-f]\{40\}$' "$plan"
drive plan-status 0 zstack-cli plan status
expect out "p1 done"

# ── plan guard: accept the legitimate close, refuse a rewritten block line ──
drive guard-accept 0 sh -c 'git add -A && zstack-cli plan guard --staged'
drive commit-plan-close 0 git commit -qm "docs(plan): close demo"
perl -pi -e 's/^(p: p1 1 output,unit\t)test -f README.md$/${1}test -f AGENTS.md/' "$repo/$plan"
drive guard-refuse 1 sh -c 'git add -A && zstack-cli plan guard --staged'
expect err "line changed or removed"
drive guard-hook-refuse 1 git commit -qm "docs(plan): rewrite proof"
expect err "line changed or removed"
drive guard-restore 0 sh -c 'git reset -q && git checkout -- . && test -z "$(git status --porcelain)"'

# ── check risk ──────────────────────────────────────────────────────────────
base=$(git -C "$repo" rev-list --max-parents=0 HEAD)
head=$(git -C "$repo" rev-parse HEAD)
drive check-risk 0 zstack-cli check risk "$base" "$head"
expect out '"always_review_hits": ["AGENTS.md"]'
expect out '"ci_config_touched": true'
drive check-risk-bad-sha 2 zstack-cli check risk 0000000000000000000000000000000000000000 "$head"

# ── check panel: three handwritten reviewer reports ─────────────────────────
pa=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
pb=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
mkdir -p "$work/reports"
for r in r1 r2; do
  printf '{"reviewer":"%s","model":"m","base_sha":"%s","head_sha":"%s","tokens":100,"status":"ok","findings":[{"axis":"Standards","file":"src/a.ts","line_start":10,"line_end":10,"severity":"major","evidence":"%s saw it"}]}\n' \
    "$r" "$pa" "$pb" "$r" >"$work/reports/$r.json"
done
printf '{"reviewer":"r3","model":"m","base_sha":"%s","head_sha":"%s","tokens":100,"status":"ok","findings":[]}\n' \
  "$pa" "$pb" >"$work/reports/r3.json"
cp "$work"/reports/*.json "$evidence/"
drive check-panel 0 zstack-cli check panel --base "$pa" --head "$pb" --budget 1000 \
  "$work/reports/r1.json" "$work/reports/r2.json" "$work/reports/r3.json"
expect out '"agreed": "2/3"'
expect err "panel: ok"
drive check-panel-sha-mismatch 0 zstack-cli check panel --base "$pa" --head "$head" --budget 1000 \
  "$work/reports/r1.json" "$work/reports/r2.json"
expect err "panel: degraded (0/2)"
expect out '"reason": "sha mismatch"'

# ── check proof ─────────────────────────────────────────────────────────────
drive check-proof 0 zstack-cli check proof -t 10 -- true 'echo proof-ran'
expect out "2 proof command(s) passed"
drive check-proof-fail 1 zstack-cli check proof -t 10 -- true 'exit 4'
expect out "FAIL (exit 4)"

# ── check worktree: create read-only, prove it, remove ──────────────────────
drive check-worktree 0 env TMPDIR="$work/tmp" zstack-cli check worktree "$head"
ro_tree=$(tail -n 1 "$cur.out")
case $ro_tree in "$work/tmp/verify-ro."*/tree | "$work/tmp//verify-ro."*/tree) ;; *) fail "worktree path outside $work/tmp: $ro_tree" ;; esac
drive check-worktree-readonly 1 touch "$ro_tree/probe"
drive check-worktree-head 0 git -C "$ro_tree" rev-parse HEAD
expect out "$head"
drive check-worktree-remove 0 zstack-cli check worktree --remove "$ro_tree"
drive check-worktree-gone 0 sh -c 'test ! -e "$1" && ! git worktree list | grep -qF "$(basename "$1")"' _ "$(dirname "$ro_tree")"
ro_tree=
drive check-worktree-refuse 2 zstack-cli check worktree --remove "$repo"

# ── git scan / group on staged files ────────────────────────────────────────
mkdir -p "$repo/src"
echo 'export const x = 1' >"$repo/src/a.ts"
echo '{"name":"x"}' >"$repo/package.json"
echo '# doc' >"$repo/docs.md"
git -C "$repo" add src/a.ts package.json docs.md
drive git-group 0 zstack-cli git group
expect out "code: src/a.ts"
expect out "deps: package.json"
expect out "docs: docs.md"
drive git-scan-clean 0 zstack-cli git scan
expect out "ok"
key="AKIA""IOSFODNN7""EXAMPLQ"   # assembled at runtime so this file holds no key
printf 'aws_key = "%s"\n' "$key" >"$repo/src/creds.ts"
git -C "$repo" add src/creds.ts
drive git-scan-hit 1 zstack-cli git scan
expect out "secret: src/creds.ts:1"
reject out "$key"
reject err "$key"
git -C "$repo" reset -q

# ── pr state with a fake gh on PATH (no network, no real PR) ────────────────
mkdir -p "$work/fakegh"
cat >"$work/fakegh/gh" <<'GH'
#!/bin/sh
echo "$*" >>"$(dirname "$0")/calls.log"
[ "$1 $2" = "pr view" ] || { echo "fake gh: unexpected: $*" >&2; exit 64; }
case $3 in
  404) echo "GraphQL: Could not resolve to a PullRequest with the number of 404." >&2; exit 1 ;;
esac
printf '{"number":%s,"state":"OPEN","headRefOid":"1111111111111111111111111111111111111111","updatedAt":"2026-12-12T00:00:00Z","statusCheckRollup":[' "$3"
printf '{"__typename":"CheckRun","workflowName":"ci","name":"build","startedAt":"2026-12-12T00:00:00Z","conclusion":"FAILURE"},'
printf '{"__typename":"CheckRun","workflowName":"ci","name":"build","startedAt":"2026-12-12T00:05:00Z","conclusion":"SUCCESS"},'
printf '{"__typename":"StatusContext","context":"lint","startedAt":"2026-12-12T00:00:00Z","state":"PENDING"}]}\n'
GH
chmod +x "$work/fakegh/gh"
drive pr-state 0 env PATH="$work/fakegh:$PATH" zstack-cli pr state 7
expect out "$(printf '7\tOPEN\t1111111111111111111111111111111111111111\t1\t0\t1\t2026-12-12T00:00:00Z')"
drive pr-state-error 1 env PATH="$work/fakegh:$PATH" zstack-cli pr state 7 404
expect out "$(printf '404\tERROR\tGraphQL: Could not resolve')"
cp "$work/fakegh/calls.log" "$evidence/gh-calls.log"
drive pr-state-gh-args 0 grep -c '^pr view 404 --json number,state,headRefOid,statusCheckRollup,updatedAt$' "$work/fakegh/calls.log"

# ── side effects for the record ─────────────────────────────────────────────
{
  echo "## git log"; git -C "$repo" log --oneline
  echo "## git status"; git -C "$repo" status --porcelain
  echo "## worktrees"; git -C "$repo" worktree list
  echo "## files"; (cd "$repo" && find . -path ./.git -prune -o -type f -print | sort)
  echo "## plan"; cat "$repo/$plan"
} >"$evidence/side-effects.txt" 2>&1
