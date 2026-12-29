#!/usr/bin/env bash
# Fixture test for "zstack-cli plan guard" in throwaway repositories (plan
# zhrn-plan-state, guard/T3; R7, R8, R13).
#
#   bash scripts/ci/test-plan-guard.sh             staged diffs: hand edits refused, verb-made diffs accepted, C1-C8
#   bash scripts/ci/test-plan-guard.sh --trailer   the commit trailer and the subject-only conventional check
#   bash scripts/ci/test-plan-guard.sh --range     guard --range <base>..<head>
#
# zstack-cli is built from cli/ on this checkout, never taken from PATH: no release
# carries "plan" (NG1). Every case prints PASS or FAIL; one FAIL exits 1.
#
# Q1 counterexamples, as decided (G4):
#   C1 close with a phase that has no verdict            refused
#   C2 same-session final close                          refused on high-risk; accepted on normal (Q16)
#   C3 copy to completed/ instead of git mv              refused
#   C4 Goal placeholders                                 dropped per Q20 (the body is prose); a phase without proofs is refused
#   C5 phase lines rewritten by hand                     refused
#   C6 APPROVED that skips the proofs                    refused: every new APPROVED line re-runs them
#   C7                                                   Q1 lists none
#   C8 close over only REQUEST_CHANGES                   refused
set -euo pipefail

MODE="default"
case "${1-}" in
  "") ;;
  --trailer) MODE="trailer" ;;
  --range) MODE="range" ;;
  -h | --help)
    sed -n '2,8p' "$0" | sed 's/^# \{0,1\}//'
    exit 0
    ;;
  *)
    echo "usage: test-plan-guard.sh [--trailer|--range]" >&2
    exit 2
    ;;
esac

ROOT=$(cd "$(dirname "$0")/../.." && pwd)
command -v bun >/dev/null 2>&1 || { echo "FAIL: bun is not on PATH" >&2; exit 1; }
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

# Nothing of the caller's git or zstack-cli setup leaks into the throwaway repositories.
export HOME="$WORK/home" XDG_CONFIG_HOME="$WORK/xdg" GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@example.com GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@example.com
unset GIT_DIR GIT_INDEX_FILE GIT_WORK_TREE ZHRN_DEFAULT_BRANCH
mkdir -p "$HOME" "$XDG_CONFIG_HOME"

(cd "$ROOT/cli" && bun build src/cli.ts --target bun --outfile "$WORK/zstack-cli.js" >/dev/null) ||
  { echo "FAIL: cannot build zstack-cli from cli/" >&2; exit 1; }
zstack-cli() { bun "$WORK/zstack-cli.js" "$@"; }
printf '#!/bin/sh\nexec bun "%s/zstack-cli.js" plan guard "$@"\n' "$WORK" > "$WORK/zstack-cli-guard"
chmod +x "$WORK/zstack-cli-guard"
guard() { zstack-cli plan guard "$@"; }
# Proof commands run through sh -c, so the wrapper cases need zstack-cli on PATH.
mkdir -p "$WORK/bin"
printf '#!/bin/sh\nexec bun "%s/zstack-cli.js" "$@"\n' "$WORK" > "$WORK/bin/zstack-cli"
chmod +x "$WORK/bin/zstack-cli"
export PATH="$WORK/bin:$PATH"
# Never a skip: a build without the guard fails this script.
git init -q "$WORK/probe"
RC=0
OUT=$(cd "$WORK/probe" && guard --staged 2>&1) || RC=$?
if [ "$RC" -ne 0 ]; then
  echo "FAIL: the zstack-cli built from cli/ has no working plan guard (exit $RC): $OUT" >&2
  exit 1
fi

PASSED=0
FAILED=0
PLAN=.monows/plans/active/demo.md
CLASSES="output,unit,integration"
PROOF="test -f README.md"
EMPTY_TREE=4b825dc642cb6eb9a060e54bf8d69288fbee4904
SHA_C=$(printf 'c%.0s' {1..40})
SHA_D=$(printf 'd%.0s' {1..40})
TAB=$(printf '\t')

sha12() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum | cut -c1-12; else shasum -a 256 | cut -c1-12; fi
}
proof_hash() { printf '%s\t%s' "$CLASSES" "$1" | sha12; } # <command>

pass() {
  PASSED=$((PASSED + 1))
  echo "PASS: $1"
}
fail() {
  FAILED=$((FAILED + 1))
  echo "FAIL: $1"
  printf '%s\n' "$OUT" | sed 's/^/      /'
}
run() { # <command...>: sets OUT and RC, never exits
  RC=0
  OUT=$("$@" 2>&1) || RC=$?
}
expect() { # <name> <rc> <pattern or ""> <command...>
  local name="$1" want="$2" pattern="$3"
  shift 3
  run "$@"
  if [ "$RC" -ne "$want" ]; then
    fail "$name (exit $RC, want $want)"
  elif [ -n "$pattern" ] && ! grep -qE -- "$pattern" <<< "$OUT"; then
    fail "$name (output lacks: $pattern)"
  else
    pass "$name"
  fi
}
check() { # <name> <test command...>
  local name="$1"
  shift
  if "$@"; then pass "$name"; else fail "$name"; fi
}

new_repo() { # <dir>: one commit, models.json, origin/master at it
  mkdir -p "$1"
  cd "$1"
  git init -q -b master
  echo x > README.md
  printf '{"judges": ["opus"]}\n' > models.json
  git add .
  git commit -q -m "chore: init"
  git update-ref refs/remotes/origin/master HEAD
  BASE=$(git rev-parse HEAD)
  H=$(proof_hash "$PROOF")
}
block() { # <lane> [<record line>...]: a plan with phases build and ship
  local lane="$1"
  shift
  printf -- '---\nzhrn-plan: 1\nlane: %s\nbase: %s rc=0\nphase: build\nphase: ship\nafter: ship build\n' "$lane" "$BASE"
  printf 'p: build 1 %s\t%s\np: ship 1 %s\t%s\n' "$CLASSES" "$PROOF" "$CLASSES" "$PROOF"
  [ $# -eq 0 ] || printf '%s\n' "$@"
  printf -- '---\n# demo\n\n## Goal\n- outcome: <placeholder>\n'
}
stage() { # plan text on stdin -> $PLAN, staged
  mkdir -p "$(dirname "$PLAN")"
  cat > "$PLAN"
  git add "$PLAN"
}
commit() { git commit -q -m "docs(plan): $1"; }
vline() { # <phase> <seq> <verdict> <mode> <judge> [<hash>]
  printf 'v: %s %s %s %s %s opus %s %s' "$1" "$2" "$3" "$4" "$5" "$(git rev-parse HEAD)" "${6-$H}"
}

# ── default: staged diffs ───────────────────────────────────────────────────
mode_default() {
  new_repo "$WORK/staged"
  expect "nothing staged under .monows/plans passes" 0 "" guard

  block normal | stage
  expect "new plan accepted" 0 "" guard --staged
  commit new

  local rc1 ok1
  rc1=$(vline build 1 REQUEST_CHANGES gate same-session)
  block normal "$rc1" | stage
  expect "REQUEST_CHANGES line accepted" 0 "" guard
  check "REQUEST_CHANGES runs no proof" test -z "$OUT"
  commit "gate build"

  block normal "${rc1/REQUEST_CHANGES/APPROVED}" | stage
  expect "verdict upgraded by editing the committed line refused" 1 "^refused: demo v build 1: .*; next: " guard
  block normal | stage
  expect "committed v line removed refused" 1 "^refused: demo v build 1: " guard

  block tiny "$rc1" | stage
  expect "lane edited by hand refused" 1 "^refused: demo lane: " guard
  block normal "$rc1" | sed "s/^base: .*/base: $SHA_C rc=0/" | stage
  expect "base edited by hand refused" 1 "^refused: demo base: " guard
  block normal "$rc1" | grep -v '^after: ' | stage
  expect "C5 phase lines rewritten by hand refused" 1 "^refused: demo (phases|after)" guard
  block normal "$rc1" | sed "s/^p: build 1 .*/p: build 1 output${TAB}true/" | stage
  expect "proof set edited in place refused" 1 "^refused: demo p build 1: " guard
  block normal "$rc1" "$(vline build 3 APPROVED gate same-session)" | stage
  expect "seq gap refused" 1 "^refused: demo v" guard
  block normal "$rc1" "$(vline build 2 APPROVED gate same-session 000000000000)" | stage
  expect "proof hash naming no proof set refused" 1 "^refused: demo v build 2: " guard
  block normal "$rc1" "v: build 2 APPROVED gate same-session" | stage
  expect "malformed line refused" 1 "^refused: demo " guard
  block normal "$rc1" | sed 's/^zhrn-plan: 1$/zhrn-plan: 2/' | stage
  expect "unknown format version refused" 1 "^refused: demo zhrn-plan: line 2: .*; next: zstack-cli --version" guard
  block normal "$rc1" "$(vline ship 1 APPROVED gate same-session)" | stage
  expect "after: ship waits for build" 1 "^refused: demo v ship 1: .*build" guard
  block normal "$rc1" "$(vline build 2 APPROVED full same-session)" | stage
  expect "H3 mode full with a same-session judge refused" 1 "^refused: demo v build 2: H3" guard

  ok1=$(vline build 2 APPROVED gate same-session)
  block normal "$rc1" "$ok1" | stage
  expect "new APPROVED line re-runs the phase proofs" 0 "$PROOF" guard
  commit "gate build approved"

  # C6: an APPROVED line cannot skip its proofs.
  local bad="test -f never.txt" badh s2
  badh=$(proof_hash "$bad")
  s2="p: ship 2 $CLASSES$TAB$bad"
  block normal "$rc1" "$ok1" "$s2" | stage
  expect "amend-shaped p line accepted" 0 "" guard
  commit "amend ship"
  block normal "$rc1" "$ok1" "$s2" "$(vline ship 1 APPROVED gate same-session "$badh")" | stage
  expect "C6 APPROVED over a failing proof refused" 1 "^refused: demo v ship 1: .*$bad" guard
  block normal "$rc1" "$ok1" "$s2" "p: ship 3 $CLASSES${TAB}true" \
    "$(vline ship 1 APPROVED gate same-session "$(proof_hash true)")" | stage
  expect "R7 proof that cannot fail refused" 1 "^refused: demo v ship 1: proof cannot fail" guard

  # C1, C8, a stale approval, then a valid close.
  local rc2 s3 ok3 b2 close
  close="close: $(git rev-parse HEAD)"
  block normal "$rc1" "$ok1" "$s2" "$close" | stage
  expect "C1 close with a phase that has no verdict refused" 1 "^refused: demo close: .*ship" guard
  rc2=$(vline ship 1 REQUEST_CHANGES gate same-session "$badh")
  block normal "$rc1" "$ok1" "$s2" "$rc2" | stage
  expect "REQUEST_CHANGES on ship accepted" 0 "" guard
  commit "gate ship"
  block normal "$rc1" "$ok1" "$s2" "$rc2" "$close" | stage
  expect "C8 close over only REQUEST_CHANGES refused" 1 "^refused: demo close: .*ship.*REQUEST_CHANGES" guard
  s3="p: ship 3 $CLASSES$TAB$PROOF"
  ok3=$(vline ship 2 APPROVED gate same-session)
  block normal "$rc1" "$ok1" "$s2" "$rc2" "$s3" "$ok3" | stage
  expect "amend then APPROVED on ship accepted" 0 "$PROOF" guard
  commit "gate ship approved"
  b2="p: build 2 $CLASSES${TAB}test -f models.json"
  block normal "$rc1" "$ok1" "$s2" "$rc2" "$s3" "$ok3" "$b2" "$close" | stage
  expect "close over a stale approval (proof set amended since) refused" 1 "^refused: demo close: .*build" guard
  block normal "$rc1" "$ok1" "$s2" "$rc2" "$s3" "$ok3" "$close" | stage
  expect "C2 close on the normal lane with same-session gates accepted (Q16)" 0 "" guard
  commit close
  block normal "$rc1" "$ok1" "$s2" "$rc2" "$s3" "$ok3" "$close" "v: build 3 BLOCKED - - - - -" | stage
  expect "a line after close refused" 1 "^refused: demo " guard
  git checkout -q HEAD -- "$PLAN"

  # C3: a close shows a move, never a copy.
  mkdir -p .monows/plans/completed
  cp "$PLAN" .monows/plans/completed/demo.md
  git add .monows/plans/completed/demo.md
  expect "C3 copy to completed/ refused" 1 "^refused: demo path: " guard
  git rm -q -f --cached .monows/plans/completed/demo.md
  rm .monows/plans/completed/demo.md
  git mv "$PLAN" .monows/plans/completed/demo.md
  expect "git mv to completed/ accepted" 0 "" guard
  git mv .monows/plans/completed/demo.md "$PLAN"

  # C4: the Goal is prose (dropped per Q20); a phase without proofs is refused.
  PLAN=.monows/plans/active/c4.md
  block normal | grep -v '^p: ship ' | stage
  expect "C4 phase without a proof set refused" 1 "^refused: c4 p ship: " guard
  block normal | stage
  expect "C4 Goal placeholders are prose the guard does not read (dropped per Q20)" 0 "" guard
  git rm -q -f --cached "$PLAN"
  rm "$PLAN"
  OUT=""
  pass "C7 (Q1 lists no C7)"

  # High-risk lane: R3, R8, the close rule of the lane (C2), and the R6 raise.
  PLAN=.monows/plans/active/risky.md
  block high-risk | stage
  commit "new risky"
  block high-risk "$(vline build 1 APPROVED gate same-session)" | stage
  expect "R3 high-risk with a same-session judge refused" 1 "^refused: risky v build 1: R3" guard
  block high-risk "$(vline build 1 APPROVED full independent | sed 's/ opus / gpt-9 /')" | stage
  expect "R8 judge model outside models.json refused" 1 "^refused: risky v build 1: R8: .*gpt-9" guard
  block high-risk "$(vline build 1 APPROVED full independent | sed "s/ $(git rev-parse HEAD) / $SHA_D /")" | stage
  expect "R8 judged sha outside the range refused" 1 "^refused: risky v build 1: R8: .*dddddddddddd" guard
  local g1 g2
  g1=$(vline build 1 APPROVED gate independent)
  g2=$(vline ship 1 APPROVED full independent)
  block high-risk "$g1" "$g2" | stage
  expect "high-risk independent gates accepted" 0 "$PROOF" guard
  commit "gate risky"
  block high-risk "$g1" "$g2" "close: $(git rev-parse HEAD)" | stage
  expect "C2 high-risk close without mode full + independent on every phase refused" 1 "^refused: risky close: .*build.*full" guard
  git checkout -q HEAD -- "$PLAN"

  PLAN=.monows/plans/active/raised.md
  block normal | stage
  commit "new raised"
  echo '{}' > package.json
  git add package.json
  block normal "$(vline build 1 APPROVED gate same-session)" | stage
  expect "R6 an always-review path raises the lane, so R3 applies" 1 "^refused: raised v build 1: R3" guard
  git rm -q -f --cached package.json
  rm package.json
  git checkout -q HEAD -- "$PLAN"

  # R6: a plan without a block is refused until it is migrated; one already in history stops no other commit.
  local migrate="next: zstack-cli plan migrate --plan old$"
  PLAN=.monows/plans/active/old.md
  old_plan REQUEST_CHANGES "$PROOF" | stage
  expect "no block: a new plan refused, naming migrate" 1 "^refused: old block: .*$migrate" guard
  commit "old shape"
  printf 'x\n' > other.txt
  git add other.txt
  expect "no block: a commit that leaves the old plan alone accepted" 0 "" guard
  git rm -q -f --cached other.txt
  { old_plan REQUEST_CHANGES "$PROOF"; echo "- more"; } | stage
  expect "no block: an edit refused, naming migrate" 1 "^refused: old block: .*$migrate" guard
  { block normal; old_plan APPROVED "$PROOF"; } | stage
  expect "finding 1: a block over a rewritten old body refused" 1 "^refused: old block: a migration keeps every old Validation" guard
  { block normal; old_plan REQUEST_CHANGES "$PROOF" | grep -v ' decision '; } | stage
  expect "no block: a migration that drops a Log decision refused" 1 "^refused: old block: .*append-only" guard
  git checkout -q HEAD -- "$PLAN"

  contract_cases

  policy_findings
  pilot_fixes_findings

  # Verb-made diffs: what the verbs write, the guard accepts.
  PLAN=.monows/plans/active/demo.md
  new_repo "$WORK/verbs"
  expect "verb: new" 0 "" zstack-cli plan new demo --lane normal --phase build --classes output,unit --proof "$PROOF"
  add_plans
  expect "verb-made new accepted" 0 "" guard
  git commit -q -m "docs(plan): new" >/dev/null 2>&1 || true
  expect "verb: amend" 0 "" zstack-cli plan amend build --classes output,unit --proof "test -f models.json"
  add_plans
  expect "verb-made amend accepted" 0 "" guard
  git commit -q -m "docs(plan): amend" >/dev/null 2>&1 || true
  expect "verb: gate" 0 "" zstack-cli plan gate build --verdict APPROVED --mode gate --judge same-session --judge-model opus
  add_plans
  expect "verb-made gate accepted, proofs re-run" 0 "test -f models.json" guard
  git commit -q -m "docs(plan): gate" >/dev/null 2>&1 || true
  expect "verb: close" 0 "" zstack-cli plan close
  add_plans
  expect "verb-made close accepted" 0 "" guard

  # zstack-cli plan abandon: ends a plan whose phases are open or BLOCKED. Only an end line lets a plan leave active/.
  PLAN=.monows/plans/active/demo.md
  local ended=.monows/plans/completed/demo.md
  new_repo "$WORK/abandonverb"
  block normal 'v: build 1 BLOCKED - - - - -' | stage
  commit "blocked plan"
  mkdir -p .monows/plans/completed
  git mv "$PLAN" "$ended"
  expect "abandon: a move to completed/ without an end line refused" 1 "^refused: demo close: a plan under completed/ needs a close or abandon line" guard
  git mv "$ended" "$PLAN"
  expect "abandon: close refused while a phase is BLOCKED" 1 "^refused: " zstack-cli plan close
  expect "abandon: no reason is a usage error" 2 "^usage: " zstack-cli plan abandon
  expect "verb: abandon" 0 "" zstack-cli plan abandon --reason "owner dropped it"
  expect "abandon: a gate on an abandoned plan refused" 1 "^refused: abandon: plan abandoned at " zstack-cli plan gate ship --verdict APPROVED --mode gate --judge same-session --judge-model opus
  add_plans
  expect "verb-made abandon accepted, no proof run" 0 "" guard
  git mv "$PLAN" "$ended"
  expect "abandon and move to completed/ in one commit accepted" 0 "" guard
  commit "abandon"
  sed 's/owner dropped it/finished/' "$ended" >"$ended.new" && mv "$ended.new" "$ended"
  git add "$ended"
  expect "abandon: a committed reason edited refused" 1 "^refused: demo abandon: line changed or removed" guard
  git checkout -q HEAD -- "$ended"
  sed '/^abandon: /d' "$ended" >"$ended.new" && mv "$ended.new" "$ended"
  git add "$ended"
  expect "abandon: a committed abandon line removed refused" 1 "^refused: demo abandon: line changed or removed" guard
  git checkout -q HEAD -- "$ended"
  git rm -q "$ended"
  expect "abandon: deleting the abandoned plan refused" 1 "^refused: demo block: the plan was deleted" guard
  git checkout -q HEAD -- "$ended"

  # zstack-cli plan base: a base-less block gains exactly the Log-derived base; the guard reads the staged body.
  PLAN=.monows/plans/active/demo.md
  new_repo "$WORK/baseverb"
  {
    block normal | sed '/^base: /d'
    printf '\n## Log\n- 2026-01-01T00:00:00Z — build — decision — baseline: %s proof rc=1\n' "$BASE"
  } | stage
  commit "base-less plan"
  expect "verb: base derives the first Log baseline" 0 "^base: $BASE rc=1$" zstack-cli plan base
  add_plans
  expect "verb-made base accepted on the staged diff" 0 "" guard
  sed "s/^base: .*/base: $SHA_C rc=1/" "$PLAN" >"$PLAN.new" && mv "$PLAN.new" "$PLAN"
  git add "$PLAN"
  expect "base changed past the Log derivation refused" 1 "^refused: demo base: " guard
}
add_plans() { git add .monows/plans 2>/dev/null || true; }

# The run contract (R3, R4, R5): hand-written blocks, one refused case per rule.
contract_cases() {
  local set="$PROOF" goal hash
  PLAN=.monows/plans/active/run.md
  goal="- outcome: it works
- requirements:
  - R1: the file is there | acceptance: \`$PROOF\` | source: owner"
  hash=$(printf 'until: live\nroles: owner client\n%s\n' "$goal" | shasum -a 256 | cut -c1-12)
  run_plan() { # <goal text> <extra block line>...
    printf -- '---\nzhrn-plan: 1\nlane: normal\nbase: %s rc=0\nuntil: live\nroles: owner client\nphase: build\na: goal 1 yes owner %s %s\np: build 1 output,unit\t%s\n' "$BASE" "$BASE" "$hash" "$set"
    printf -- '---\n# run\n\n## Goal\n%s\n\n## Log\n\n## Validation\n' "$1" | { [ $# -eq 1 ] || printf '%s\n' "${@:2}"; cat; }
  }
  run_plan "$goal" | stage
  expect "contract: a confirmed plan accepted" 0 "" guard
  commit "new run"
  run_plan "$goal
- non-goals: refunds" | stage
  expect "contract R3: a Goal edit without a confirmation refused" 1 "^refused: run goal: .*zstack-cli plan answer goal <yes.no> --by owner" guard
  run_plan "$goal" | sed 's/^until: live$/until: pr/' | stage
  expect "contract R3: a changed until refused" 1 "^refused: run contract: until or roles changed" guard
  run_plan "$goal" "$(printf 'p: build 2 output,unit\ttrue')" | stage
  expect "contract R4: an amend that drops the acceptance command refused" 1 "^refused: run acceptance R1: " guard
  run_plan "$goal" "a: deploy 1 yes agent $BASE $hash" | stage
  expect "contract: a deploy answered by the agent refused" 1 "^refused: run a deploy 1: agent may not answer deploy" guard
  run_plan "$goal" "v: build 1 APPROVED gate same-session m $(git rev-parse HEAD) $(proof_hash "$PROOF")" "close: $(git rev-parse HEAD)" | stage
  expect "contract R5: a live run without its approvals does not close" 1 "^refused: run close: the last deploy answer is not a yes" guard
  git checkout -q HEAD -- "$PLAN"
  PLAN=.monows/plans/active/old.md
}

# ── R7 (formal-gate): .monows/proof-policy.json ─────────────────────────────
POLICY=.monows/proof-policy.json
WVIOL="zstack-cli check formal --expect violation --violation-exit 1 -- false"
# The domain's own checks; WVIOL is one the policy does not name.
DPASS="zstack-cli check formal --expect pass -- test -f README.md"
DVIOL="zstack-cli check formal --expect violation --violation-exit 1 -- test -f absent"
domain() { # <glob> <class> [<checks, JSON strings>]: one policy entry named core
  printf '{"name":"core","globs":["%s"],"class":"%s","checks":[%s]}' "$1" "$2" "${3:-"\"$DPASS\",\"$DVIOL\""}"
}
policy_v2() { local IFS=,; printf '{"version":2,"domains":[%s]}' "$*"; }
pset_hash() { # <classes> <proof>...: the proof-set hash of block.ts
  local classes="$1"
  shift
  local IFS="$TAB"
  printf '%s\t%s' "$classes" "$*" | sha12
}
pblock() { # <classes> <proofs, tab-joined> [<record line>...]: lane normal, one phase build, a ## Log
  local classes="$1" proofs="$2"
  shift 2
  printf -- '---\nzhrn-plan: 1\nlane: normal\nbase: %s rc=0\nphase: build\np: build 1 %s\t%s\n' "$BASE" "$classes" "$proofs"
  [ $# -eq 0 ] || printf '%s\n' "$@"
  printf -- '---\n# demo\n\n## Log\n- 2026-12-21T00:00:00Z — build — start — seed\n'
}
owner_line() { printf -- '- 2026-12-21T00:01:00Z — build — decision — owner 2026-12-21: %s\n' "$1"; }
policy_repo() { # <dir> <policy text or "">: the policy committed at origin/master, a plan committed on top
  new_repo "$1"
  if [ -n "$2" ]; then
    mkdir -p .monows && printf '%s\n' "$2" > "$POLICY"
    git add "$POLICY"
    git commit -q -m "chore: policy"
    git update-ref refs/remotes/origin/master HEAD
    BASE=$(git rev-parse HEAD)
  fi
  PLAN=.monows/plans/active/demo.md
}
gate_with() { # <classes> <proof>...: stage src/a.ts, then amend build to that set and gate it APPROVED (as amend + gate write)
  local classes="$1"
  shift
  local IFS="$TAB" proofs
  proofs="$*"
  mkdir -p src && echo 1 > src/a.ts && git add src/a.ts
  pblock output,unit "$PROOF" "p: build 2 $classes$TAB$proofs" "$(vline build 1 APPROVED gate same-session "$(pset_hash "$classes" "$@")")" | stage
}
RULE=$(policy_v2 "$(domain 'src/**' model)")

policy_findings() {
  policy_repo "$WORK/p0" ""
  pblock output,unit "$PROOF" | stage
  commit new
  gate_with output,unit "$PROOF"
  expect "R7 policy: no policy file at the base adds no requirement" 0 "$PROOF" guard

  policy_repo "$WORK/p1" "$RULE"
  pblock output,unit "$PROOF" | stage
  commit new
  gate_with output,unit "$PROOF"
  expect "R7 policy: a matching path without the class refused" 1 "^refused: demo v build 1: POLICY: .*lacks class model.*; next: zstack-cli plan amend build --classes output,unit,model" guard
  gate_with output,unit,model "$PROOF"
  expect "R7 policy: the class without the domain checks passes at commit time, which names them for CI" 0 "^covered: core: not run at commit time, zstack-cli plan guard --range in CI runs it: $DVIOL\$" guard
  gate_with output,unit,model "$DPASS" "$DVIOL"
  expect "R7 policy: the class with every domain check passes, proofs re-run" 0 "re-executing proof .*--expect violation" guard
  git reset -q --hard
  mkdir -p docs && echo 1 > docs/a.md && git add docs/a.md
  pblock output,unit "$PROOF" "$(vline build 1 APPROVED gate same-session "$(pset_hash output,unit "$PROOF")")" | stage
  expect "R7 policy: a path no glob matches adds no requirement" 0 "$PROOF" guard
  git reset -q --hard

  policy_repo "$WORK/p2" "${RULE%\}}"
  pblock output,unit "$PROOF" | stage
  commit new
  gate_with output,unit,model "$DPASS" "$DVIOL"
  expect "R7 policy: a policy at the base that does not parse is refused (fail closed)" 1 "^refused: demo v build 1: POLICY: .*does not parse" guard
  git reset -q --hard
  policy_repo "$WORK/p2b" "$(policy_v2 "$(domain 'src/**' modle)")"
  pblock output,unit "$PROOF" | stage
  commit new
  gate_with output,unit "$PROOF"
  expect "R7 policy: an unknown class in the policy is refused (fail closed)" 1 "^refused: demo v build 1: POLICY: .*does not parse" guard
  git reset -q --hard

  policy_repo "$WORK/p3" "$RULE"
  pblock output,unit "$PROOF" | stage
  commit new
  printf '%s\n' "$(policy_v2 "$(domain 'src/**' model)" "$(domain 'lib/**' property | sed 's/"core"/"lib"/')")" > "$POLICY"
  git add "$POLICY"
  pblock output,unit "$PROOF" "$(vline build 1 APPROVED gate same-session "$(pset_hash output,unit "$PROOF")")" | stage
  expect "R7 policy: a change to the policy file raises the lane to high-risk" 1 "^refused: demo v build 1: R3" guard
  git reset -q --hard

  printf '%s\n' "$(policy_v2)" > "$POLICY"
  git add "$POLICY"
  expect "R7 policy: removing a domain without an owner line refused" 1 "^refused: \.monows/proof-policy\.json: POLICY WEAKEN: removes core without" guard
  printf '%s\n' "$(policy_v2 "$(domain 'src/**' property)")" > "$POLICY"
  git add "$POLICY"
  expect "R7 policy: lowering a class without an owner line refused" 1 "^refused: \.monows/proof-policy\.json: POLICY WEAKEN: removes core class model" guard
  { pblock output,unit "$PROOF"; owner_line "approve removing core class model from .monows/proof-policy.json"; } | stage
  expect "R7 policy: lowering a class with the owner line allowed" 0 "" guard
  printf '%s\n' "$(policy_v2 "$(domain 'src/**' model "\"$DPASS\",\"$WVIOL\"")")" > "$POLICY"
  git add "$POLICY"
  expect "R7 policy: swapping a check with an owner line for another part refused" 1 "POLICY WEAKEN: removes core check 2 \($DVIOL\)" guard
  { pblock output,unit "$PROOF"; owner_line "approve removing core check 2 from .monows/proof-policy.json"; } | stage
  expect "R7 policy: swapping a check with its owner line allowed" 0 "" guard
  git rm -q -f "$POLICY"
  { pblock output,unit "$PROOF"; owner_line "approve removing lib from .monows/proof-policy.json"; } | stage
  expect "R7 policy: deleting the file with an owner line for another domain refused" 1 "POLICY WEAKEN: removes core without" guard
  { pblock output,unit "$PROOF"; owner_line "approve removing core from .monows/proof-policy.json"; } | stage
  expect "R7 policy: deleting the file with the owner line allowed" 0 "" guard
  git reset -q --hard
  printf '%s\n' "$(policy_v2 "$(domain 'src/**' proof)")" > "$POLICY"
  git add "$POLICY"
  expect "R7 policy: raising a class needs no owner line" 0 "" guard
  printf 'not json\n' > "$POLICY"
  git add "$POLICY"
  expect "R7 policy: a policy change that does not parse refused" 1 "^refused: \.monows/proof-policy\.json: POLICY: .*does not parse" guard
  git reset -q --hard
  PLAN=.monows/plans/active/demo.md
}
# Plan pilot-fixes, phase guard (R4): wrapper-name, GIT_* pass-through.
pf_gate() { # <proof>: amend build to output,unit with that one proof and gate it APPROVED
  pblock output,unit "$PROOF" "p: build 2 output,unit$TAB$1" "$(vline build 1 APPROVED gate same-session "$(pset_hash output,unit "$1")")" | stage
}
pilot_fixes_findings() {
  new_repo "$WORK/pf"
  pblock output,unit "$PROOF" | stage
  commit new
  # GIT_* pass-through: the caller's GIT_* variables never reach a re-run proof.
  pf_gate "! env | grep -q '^GIT_'"
  expect "GIT_*: a re-run proof sees no caller GIT_DIR, GIT_INDEX_FILE or GIT_WORK_TREE" 0 "re-executing proof" \
    env GIT_DIR="$PWD/.git" GIT_INDEX_FILE="$PWD/.git/index" GIT_WORK_TREE="$PWD" GIT_ZHRN_PROBE=1 bun "$WORK/zstack-cli.js" plan guard
  git reset -q --hard

  # wrapper-name: zstack-cli-<anything> is not the wrapper; zstack-cli-dev is.
  printf '#!/bin/sh\nexec bun "%s/zstack-cli.js" "$@"\n' "$WORK" > "$WORK/bin/zstack-cli-dev"
  cp "$WORK/bin/zstack-cli-dev" "$WORK/bin/zstack-cli-fake"
  chmod +x "$WORK/bin/zstack-cli-dev" "$WORK/bin/zstack-cli-fake"
  policy_repo "$WORK/pf-wrap" "$(policy_v2 "$(domain 'src/**' model "\"zstack-cli-fake check formal --expect pass -- true\",\"$DVIOL\"")")"
  pblock output,unit "$PROOF" | stage
  commit new
  gate_with output,unit,model "zstack-cli-fake check formal --expect pass -- true" "$DVIOL"
  expect "wrapper-name: zstack-cli-fake check formal is no wrapper, so the policy does not parse" 1 "^refused: demo v build 1: POLICY: .*domains\[0\]: checks lacks a zstack-cli check formal --expect pass command" guard
  policy_repo "$WORK/pf-wrap2" "$(policy_v2 "$(domain 'src/**' model "\"zstack-cli-dev check formal --expect pass -- true\",\"$DVIOL\"")")"
  pblock output,unit "$PROOF" | stage
  commit new
  gate_with output,unit,model "zstack-cli-dev check formal --expect pass -- true" "$DVIOL"
  expect "wrapper-name: zstack-cli-dev check formal counts" 0 "re-executing proof .*zstack-cli-dev" guard
  git reset -q --hard
}
old_plan() { # <verdict> <command>: the five-section shape, one Validation entry
  local tick='`'
  printf -- '---\nstatus: active\nlane: normal\n---\n# old\n\n## Log\n- 2026-01-01T00:00:00Z — build — decision — keep\n\n## Validation\n\n'
  printf -- '- 2026-01-01T00:00:00Z — phase %sbuild%s — verdict: %s — mode: gate\n' "$tick" "$tick" "$1"
  printf -- '  - %s%s%s — rc=0\n  - proof_classes: output, unit\n  - judge: same-session\n' "$tick" "$2" "$tick"
}

# ── --trailer ───────────────────────────────────────────────────────────────
mode_trailer() {
  new_repo "$WORK/trailer"
  local msg="$WORK/MSG"
  printf 'fix: no plan staged\n' > "$msg"
  expect "no plan staged: prepare leaves the message alone" 0 "" guard --trailer prepare "$msg"
  check "message unchanged" test "$(cat "$msg")" = "fix: no plan staged"
  expect "no plan staged: check accepts a conventional subject" 0 "" guard --trailer check "$msg"
  printf 'update things\n\nfeat: a conventional line in the body\n' > "$msg"
  expect "the conventional check reads the subject only" 1 "^refused: subject: " guard --trailer check "$msg"

  block normal | stage
  printf 'docs(plan): new\n' > "$msg"
  expect "missing trailer rejected" 1 '^refused: trailer: missing "Plan: demo phase: build"' guard --trailer check "$msg"
  expect "prepare adds the trailer" 0 "" guard --trailer prepare "$msg"
  check "the message ends with Plan: demo phase: build" test "$(cat "$msg")" = "$(printf 'docs(plan): new\n\nPlan: demo phase: build')"
  expect "prepared message accepted" 0 "" guard --trailer check "$msg"
  expect "prepare is idempotent" 0 "" guard --trailer prepare "$msg"
  check "one trailer line" test "$(grep -c '^Plan: ' "$msg")" -eq 1
  printf 'docs(plan): new\n\nPlan: demo phase: ship\n' > "$msg"
  expect "mismatched trailer rejected" 1 "^refused: trailer: .*does not match the staged block" guard --trailer check "$msg"
  commit new

  block normal "$(vline build 1 APPROVED gate same-session)" "$(vline ship 1 REQUEST_CHANGES gate same-session)" | stage
  printf 'docs(plan): gate\n' > "$msg"
  expect "prepare on a gate commit" 0 "" guard --trailer prepare "$msg"
  expect "the trailer names the phase of the last line the commit adds" 0 "^Plan: demo phase: ship$" cat "$msg"

  block normal | sed 's/^zhrn-plan: 1$/zhrn-plan: 2/' | stage
  printf 'docs(plan): newer\n' > "$msg"
  expect "prepare refuses an unknown format version" 1 "^refused: demo zhrn-plan: line 2: " guard --trailer prepare "$msg"
  check "the refused message is unchanged" test "$(cat "$msg")" = "docs(plan): newer"
  expect "check refuses an unknown format version" 1 "^refused: demo zhrn-plan: line 2: " guard --trailer check "$msg"
}

# ── --range ─────────────────────────────────────────────────────────────────
mode_range() {
  new_repo "$WORK/range"
  local c0="$BASE" c1 c2 c3 ok
  block normal | stage
  commit new
  c1=$(git rev-parse HEAD)
  ok=$(vline build 1 APPROVED gate same-session)
  block normal "$ok" | stage
  commit gate
  c2=$(git rev-parse HEAD)
  block normal "${ok/ gate / bounded }" | stage
  commit "hand edit"
  c3=$(git rev-parse HEAD)

  expect "range with a new plan accepted" 0 "" guard --range "$c0..$c1"
  expect "range with a gate line accepted, proofs re-run" 0 "$PROOF" guard --range "$c1..$c2"
  expect "range over both commits accepted" 0 "" guard --range "$c0..$c2"
  expect "range holding a hand-edited line refused" 1 "^refused: demo v build 1: " guard --range "$c2..$c3"
  block normal "$ok" | sed 's/^zhrn-plan: 1$/zhrn-plan: 2/' | stage
  commit "newer format"
  expect "range with an unknown format version refused" 1 "^refused: demo zhrn-plan: line 2: " guard --range "$c3..HEAD"
  expect "range from the empty tree (a new ref) accepted" 0 "" guard --range "$EMPTY_TREE..$c1"
  expect "range without a plan change passes" 0 "" guard --range "$c0..$c0"
  expect "range with an unknown base exits 3" 3 "^error: zstack-cli plan guard: " guard --range "nope..$c1"
  expect "range without .. is a usage error" 2 "^usage: " guard --range "$c1"

  new_repo "$WORK/range-base"
  local b1 b2
  {
    block normal | sed '/^base: /d'
    printf '\n## Log\n- 2026-01-01T00:00:00Z — build — decision — baseline: %s proof rc=1\n' "$BASE"
  } | stage
  commit "base-less plan"
  b1=$(git rev-parse HEAD)
  zstack-cli plan base >/dev/null
  add_plans
  commit "write base"
  b2=$(git rev-parse HEAD)
  expect "range accepts a verb-made base addition" 0 "" guard --range "$b1..$b2"

  # R7 policy: read at the range base, never at its head. Mode full + independent, since the policy file raises the lane.
  local r0 r1 r2 r3 hr="output,unit,integration" g
  policy_repo "$WORK/range-policy" ""
  pblock "$hr" "$PROOF" | stage
  commit new
  r0=$(git rev-parse HEAD)
  printf '%s\n' "$RULE" > "$POLICY"
  git add "$POLICY"
  commit policy
  r1=$(git rev-parse HEAD)
  mkdir -p src && echo 1 > src/a.ts && git add src/a.ts
  g=$(vline build 1 APPROVED full independent "$(pset_hash "$hr" "$PROOF")")
  pblock "$hr" "$PROOF" "$g" | stage
  commit gate
  r2=$(git rev-parse HEAD)
  expect "R7 policy (range): a policy added inside the range is not read (the base has none)" 0 "$PROOF" guard --range "$r0..$r2"
  expect "R7 policy (range): the policy at the base binds the range" 1 "^refused: demo v build 1: POLICY: .*lacks class model" guard --range "$r1..$r2"
  git rm -q "$POLICY"
  { pblock "$hr" "$PROOF" "$g"; owner_line "approve removing core from .monows/proof-policy.json"; } | stage
  commit "drop policy"
  r3=$(git rev-parse HEAD)
  expect "R7 policy (range): a policy deleted at the head still binds from the base" 1 "^refused: demo v build 1: POLICY: .*lacks class model" guard --range "$r1..$r3"
  if grep -q 'POLICY WEAKEN' <<< "$OUT"; then fail "R7 policy (range): the owner-approved deletion is no weakening refusal"; else pass "R7 policy (range): the owner-approved deletion is no weakening refusal"; fi

  # COVERED: no plan in the range, and the domain's checks still decide it.
  local s0
  policy_repo "$WORK/range-covered" "$RULE"
  s0=$(git rev-parse HEAD)
  mkdir -p src && echo 1 > src/a.ts && git add src/a.ts
  commit "covered change"
  expect "planless covered change: the checks run and pass" 0 "^covered: core: exit 0 in .*: $DVIOL\$" guard --range "$s0..HEAD"
  echo 1 > absent && git add absent
  commit "break the check"
  expect "planless covered change: a failing check refused" 1 "^refused: covered core: COVERED: check exited 1: $DVIOL" guard --range "$s0..HEAD"
  expect "planless covered change: --no-proofs leaves the checks to CI" 0 "^covered: core: not rerun \(--no-proofs\).*: $DVIOL\$" guard --range "$s0..HEAD" --no-proofs
  s0=$(git rev-parse HEAD)
  echo 1 > other && git add other
  commit "outside the domain"
  expect "a change outside every domain runs no check" 0 "" guard --range "$s0..HEAD"
  if grep -q '^covered: ' <<< "$OUT"; then fail "a change outside every domain prints no check"; else pass "a change outside every domain prints no check"; fi
}

"mode_$MODE"
echo "test-plan-guard ($MODE): $PASSED passed, $FAILED failed"
[ "$FAILED" -eq 0 ]
