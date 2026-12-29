#!/usr/bin/env bash
# test-autonomous-run.sh - a scratch run goes from the goal to a fake deploy and stops once on the way.
#
# Usage: bash scripts/ci/test-autonomous-run.sh [MODE...]   no mode runs every mode but --selftest
#   --stop         one stop, before the deploy, and nothing is deployed before the yes (R1)
#   --quiet        nothing waits for a person between the goal answer and that stop (R2)
#   --environment  a check command that exits 127 is recorded as a broken environment (R3)
#   --approved     only the approved commit is deployed; the plan file alone may differ (R7)
#   --merge        zstack-cli pr may-merge: all four checks present, then each one missing; a fix PR needs two (R8)
#   --limit        a failed check is rerun at most twice per unit, then the run stops (R9)
#   --live         a failed live check rolls back and records no, a passing one records yes (R10)
#   --selftest     each mode fails on a copy with its rule broken
#
# The repository, the remote, the pull request and the deploy are throwaway: deploy.sh writes the
# commit it was given to a marker file. zstack-cli is built from cli/, never taken from PATH, and the bash
# blocks under "## Commands" of the playbook are run as they stand there.
# It proves what zstack-cli decides and records and what those blocks do. It does not prove that an agent
# follows the playbook, or that a person typed the deploy yes: this script types it too.
# AUTONOMOUS_RUN_ROOT points at another tree holding cli/ and skills/ (the self-test uses it).
# Exit codes: 0 pass, 1 a check failed, 2 usage.
set -euo pipefail
export LC_ALL=C
HERE=$(cd "$(dirname "$0")/../.." && pwd)
ROOT=${AUTONOMOUS_RUN_ROOT:-$HERE}
# Run from inside a Git hook, the caller's GIT_* would steer the scratch repositories.
# shellcheck disable=SC2046
unset $(git rev-parse --local-env-vars)

MODES='stop quiet environment approved merge limit live'
run=()
for arg in "$@"; do
  case " $MODES selftest " in
    *" ${arg#--} "*) run+=("${arg#--}") ;;
    *) sed -n '4,12p' "$HERE/scripts/ci/test-autonomous-run.sh" | sed 's/^# \{0,1\}//' >&2; exit 2 ;;
  esac
done
# shellcheck disable=SC2206 # the modes are words
[ ${#run[@]} -gt 0 ] || run=($MODES)

T=$(mktemp -d)
trap 'rm -rf "${T:?}"' EXIT
die() { echo "FAIL  $mode: $*" >&2; exit 1; }
ok() { echo "ok    $mode: $*"; }

PLAYBOOK=$ROOT/skills/poteto/playbooks/autonomous-run.md
# block NAME: the bash block under "### NAME" of the playbook.
block() {
  awk -v want="### $1" '$0 == want { on = 1; next } on && /^#/ { exit } on && /^```bash$/ { code = 1; next } code && /^```$/ { exit } code' "$PLAYBOOK"
}
# play NAME: runs that block as the agent would, in the scratch repository. Its exit code is the result.
play() {
  local code
  code=$(block "$1")
  [ -n "$code" ] || die "the playbook has no bash block under '### $1'"
  bash -uc "$code" >"$OUT" 2>&1
}

build() {
  mkdir -p "$T/bin"
  (cd "$ROOT/cli" && bun build src/cli.ts --target bun --outfile "$T/bin/zstack-cli") >"$T/build.log" 2>&1 || { cat "$T/build.log" >&2; exit 1; }
  chmod +x "$T/bin/zstack-cli"
  cat >"$T/bin/gh" <<'GH'
#!/bin/sh
[ "$1 $2 $4" = "pr view --json" ] || { echo "fake gh: unsupported call: $*" >&2; exit 1; }
cat "$FAKE_PR"
GH
  chmod +x "$T/bin/gh"
}
if [ "${run[*]}" != selftest ]; then build; fi
export PATH="$T/bin:$PATH" HOME="$T/home" XDG_CONFIG_HOME="$T/config" GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL="$T/gitconfig"
mkdir -p "$HOME"
cat >"$T/gitconfig" <<'CFG'
[user]
	name = scratch
	email = scratch@example.invalid
[init]
	defaultBranch = main
CFG

# The names the playbook's blocks read.
export slug=demo base=main pr=7 unit=main plan_file=.monows/plans/active/demo.md
export MARKER='' FAKE_PR='' fix='' sha='' deploy='' rollback='' version_cmd='' live_check=''
CLASSES=output,unit,integration,property

next() { zstack-cli plan next | tee -a "$R/next.log"; }
commit() { git add -A && git commit -q -m "chore: $1" && git rev-parse HEAD; }

# start UNTIL: a fresh repository with a confirmed goal, one phase and nothing built.
start() {
  R=$(mktemp -d "$T/job.XXXX")
  git init -q --bare "$R/remote.git"
  git init -q "$R/repo"
  cd "$R/repo"
  git remote add origin "$R/remote.git"
  echo draft >app.txt
  # shellcheck disable=SC2016 # deploy.sh reads its own $1
  echo 'printf "%s\n" "$1" >"$MARKER"' >deploy.sh
  commit init >/dev/null
  git push -q origin main
  git fetch -q origin
  git checkout -q -b job
  MARKER=$R/marker
  version_cmd="cat '$MARKER' 2>/dev/null || echo none"
  live_check="grep -q ready app.txt"
  zstack-cli plan new "$slug" --lane normal >/dev/null
  cat >>"$plan_file" <<'PLAN'

## Goal
- outcome: the app is ready
- success_signal: the live version says ready
- assumptions: none
- requirements:
  - R1: the app says ready | acceptance: `grep -q ready app.txt` | source: owner

## Log

## Validation
PLAN
  local lock=(plan lock --until "$1" --decides owner --accepts client --by agent) hash
  hash=$(zstack-cli "${lock[@]}" 2>&1 | grep -oE '[-]-confirm [0-9a-f]{12}' | head -1 | cut -d' ' -f2) || true
  [ -n "$hash" ] || die "lock printed no hash"
  zstack-cli "${lock[@]}" --confirm "$hash"
  zstack-cli plan new "$slug" --phase main --classes "$CLASSES" --proof 'grep -q ready app.txt' >/dev/null
  grep -q '^base: .* rc=1$' "$plan_file" || die "the exit condition was not seen false first"
  next >/dev/null
}
# iterate: two attempts, the first fails the check and is retried as the playbook says.
iterate() {
  echo wrong >app.txt
  if grep -q ready app.txt; then die "the first attempt was meant to fail"; fi
  cause='the text was wrong' play Retry || die "the first retry was refused: $(cat "$OUT")"
  next >/dev/null
  echo ready >app.txt
  grep -q ready app.txt
  next >/dev/null
  commit 'build the app' >/dev/null
}
# gate [MODE JUDGE]: the verdict on HEAD, committed on its own.
gate() {
  zstack-cli plan gate main --verdict APPROVED --mode "${1:-full}" --judge "${2:-independent}" --judge-model opus --sha "$(git rev-parse HEAD)"
  commit 'gate the phase' >/dev/null
}
approve() { # approve SHA: this script plays the owner and the client
  zstack-cli plan answer deploy yes --by owner --sha "$1"
  zstack-cli plan answer accept yes --by client --sha "$1"
  commit 'record the answers' >/dev/null
}
# land: the merge commit on the base; sha names it.
land() {
  git checkout -q main
  git merge -q --no-ff -m 'chore: merge the job' job
  git push -q origin main
  git fetch -q origin
  sha=$(git rev-parse HEAD)
}
# ship_ready: a job that is approved and merged, with an older version running.
ship_ready() {
  start live
  iterate
  gate
  approve "$(git rev-parse HEAD)"
  land
  old=$(git rev-parse 'main^1')
  sh deploy.sh "$old"
  deploy="sh deploy.sh $sha"
  rollback="sh deploy.sh $old"
}
running() { cat "$MARKER"; }
# commit_on_base NAME: somebody else's commit lands on the base.
commit_on_base() {
  git clone -q "$R/remote.git" "$R/$1"
  (cd "$R/$1" && echo "$1" >"$1.txt" && commit "land $1" >/dev/null && git push -q origin main)
}

mode_stop() {
  start live
  iterate
  gate
  local waits out
  out=$(next) || die "next failed: $(tail -1 "$R/next.log")"
  grep -q '^waiting for deploy and accept' <<<"$out" || die "the run does not stop before the deploy: $(tail -1 "$R/next.log")"
  waits=$(grep -cE '^(goal not confirmed|waiting for deploy and accept)| BLOCKED;' "$R/next.log" || true)
  [ "$waits" = 1 ] || die "$waits stops recorded, want 1"
  sha=$(git rev-parse HEAD) deploy="sh deploy.sh $(git rev-parse HEAD)" rollback=false
  if play Deploy; then die "the deploy block ran without the yes"; fi
  [ ! -e "$MARKER" ] || die "deployed $(running) before the yes"
  grep -q 'no current yes to deploy' "$OUT" || die "refused for another reason: $(cat "$OUT")"
  ok "one stop, before the deploy, and no marker file"
}

mode_quiet() {
  start live
  iterate
  gate
  [ "$(grep -c . "$R/next.log")" -ge 3 ] || die "the run asked zstack-cli plan next fewer than 3 times"
  if grep -E '^(goal not confirmed|waiting for)| BLOCKED;' "$R/next.log"; then die "a step before the stop waits for a person"; fi
  [ "$(grep -c '^a: ' "$plan_file")" = 1 ] || die "an answer besides the goal's is on record: $(grep '^a: ' "$plan_file")"
  if grep -q ' — blocked — ' "$plan_file"; then die "the Log holds a blocker"; fi
  ok "no question between the goal answer and the stop"
}

mode_environment() {
  ship_ready
  live_check=no-such-tool-for-the-live-check
  if play Deploy; then die "a check that cannot run passed"; fi
  grep -q ' — plan — blocked — environment: ' "$plan_file" || die "exit 127 is not recorded as an environment failure"
  ship_ready
  live_check='exit 1'
  if play Deploy; then die "a failing check passed"; fi
  if grep -q 'environment: ' "$plan_file"; then die "a product failure is recorded as an environment failure"; fi
  ok "exit 127 reads environment, exit 1 does not"
}

mode_approved() {
  ship_ready
  play Deploy || die "the approved commit was refused: $(cat "$OUT")"
  [ "$(running)" = "$sha" ] || die "running $(running), want the merged commit $sha"
  ship_ready
  echo 'ready, and more' >app.txt
  sha=$(commit 'change the app after the yes')
  deploy="sh deploy.sh $sha"
  git push -q origin main
  if play Deploy; then die "a commit changed after the yes was deployed"; fi
  grep -q 'changed after the approval: app.txt' "$OUT" || die "refused for another reason: $(cat "$OUT")"
  [ "$(running)" = "$old" ] || die "running $(running) after a refusal, want $old"
  # The approved commit without what landed on the base meanwhile.
  ship_ready
  commit_on_base other
  if play Deploy; then die "a commit that lacks the base's work was deployed"; fi
  grep -q '^refused: --onto: ' "$OUT" || die "refused for another reason: $(cat "$OUT")"
  [ "$(running)" = "$old" ] || die "running $(running) after a refusal, want $old"
  ok "the approved commit is deployed, a changed one is not"
}

mode_live() {
  ship_ready
  play Deploy || die "a good deploy failed: $(cat "$OUT")"
  grep -q "^a: live 1 yes agent $sha " "$plan_file" || die "no live yes for $sha"
  # Run again on a commit that already runs: checked, not deployed twice.
  deploy='exit 1'
  play Deploy || die "a commit that already runs was not just checked: $(cat "$OUT")"
  [ "$(grep '^a: live ' "$plan_file" | tail -1 | cut -d' ' -f4)" = yes ] || die "no live yes after the second check"
  zstack-cli plan close || die "the run does not close after a live yes"
  ship_ready
  live_check='exit 1'
  if play Deploy; then die "a bad deploy passed"; fi
  grep -q "^a: live 1 no agent $sha " "$plan_file" || die "no live no for $sha"
  [ "$(running)" = "$old" ] || die "running $(running) after a bad deploy, want $old"
  if zstack-cli plan close 2>/dev/null; then die "the run closes after a live no"; fi
  # The check fails on a commit that already ran: the version before it is not known, so nothing was rolled back.
  ship_ready
  sh deploy.sh "$sha"
  live_check='exit 1' rollback=true
  play Deploy && die "a bad version that already ran passed" || [ $? = 3 ] || die "a bad version still runs and reads as rolled back: $(cat "$OUT")"
  # A rollback that fails, does nothing, takes the service down, or restores it but reports a failure.
  # shellcheck disable=SC2016 # the rollback reads MARKER itself
  for broken in false true 'rm "$MARKER"' 'printf "%s\n" "$old" >"$MARKER"; exit 1'; do
    ship_ready
    export old
    live_check='exit 1' rollback=$broken
    play Deploy && die "a bad deploy passed with rollback '$broken'" || [ $? = 3 ] || die "rollback '$broken' reads like one that worked: $(cat "$OUT")"
  done
  # A deploy that leaves the old version running, or fails, is rolled back too, and its yes is used up.
  for broken in true false; do
    ship_ready
    deploy=$broken rollback="touch '$R/rolled-back'"
    if play Deploy; then die "a deploy that did nothing passed"; fi
    [ -e "$R/rolled-back" ] || die "deploy '$broken' was not rolled back"
    if grep -q '^a: live ' "$plan_file"; then die "a live answer for a version that never ran"; fi
    grep -q "^a: deploying 1 yes agent $sha " "$plan_file" || die "deploy '$broken' left no record"
    deploy="sh deploy.sh $sha"
    if play Deploy; then die "deploy '$broken' was tried again on the same yes"; fi
    grep -q 'was started on the last deploy yes' "$OUT" || die "refused for another reason: $(cat "$OUT")"
    [ "$(running)" = "$old" ] || die "running $(running) after a refusal, want $old"
    zstack-cli plan answer deploy yes --by owner --sha "$sha"
    play Deploy || die "a new yes was refused: $(cat "$OUT")"
    zstack-cli plan close || die "the run does not close after a new yes and a passing check"
  done
  ok "a pass records yes, a failure records no and rolls back"
}

mode_limit() {
  start merged
  export cause='still failing'
  play Retry || die "retry 1 was refused: $(cat "$OUT")"
  play Retry || die "retry 2 was refused: $(cat "$OUT")"
  unit=main/other play Retry || die "another unit was refused: $(cat "$OUT")"
  if play Retry; then die "a third retry was allowed"; fi
  [ "$(grep -c ' — main — decision — retry: ' "$plan_file")" = 2 ] || die "want 2 retries on record"
  grep -q ' — main — blocked — ' "$plan_file" || die "the stop is not in the Log"
  local out
  out=$(next) || die "next failed: $(tail -1 "$R/next.log")"
  grep -q ' BLOCKED;' <<<"$out" || die "the run goes on after the limit: $(tail -1 "$R/next.log")"
  mkdir sub
  if (cd sub && unit=main/third play Retry); then die "a retry was allowed where the plan cannot be read"; fi
  ok "two retries per unit, then blocked"
}

mode_merge() {
  FAKE_PR=$T/pr.json
  local green='{"__typename":"CheckRun","workflowName":"ci","name":"test","startedAt":"1","conclusion":"SUCCESS"}'
  local red=${green/test/lint} waiting=${green/test/lint} skipped=${green/SUCCESS/SKIPPED}
  red=$green,${red/SUCCESS/FAILURE} waiting=$green,${waiting/SUCCESS/}
  rollup() { printf '{"number":7,"state":"OPEN","isDraft":false,"mergeable":"MERGEABLE","headRefOid":"%s","statusCheckRollup":[%s]}\n' "$(git rev-parse HEAD)" "$1" >"$FAKE_PR"; }
  allowed() { # allowed WHAT
    play Merge || die "$1: refused: $(cat "$OUT")"
    [ "$(tail -1 "$OUT")" = "$(git rev-parse HEAD)" ] || die "$1: printed $(cat "$OUT"), not the head"
  }
  refused() { # refused WHAT FIELD
    if play Merge; then die "$1: allowed"; fi
    [ "$(grep -c '^refused: ' "$OUT")" = 1 ] || die "$1: want one refusal, got $(cat "$OUT")"
    grep -q "^refused: $2: " "$OUT" || die "$1: refused for another reason: $(cat "$OUT")"
  }
  # job CLASSES [MODE JUDGE]: gated and pushed
  job() { CLASSES=$1; start merged; iterate; gate "${2:-full}" "${3:-independent}"; rollup "$green"; }

  job output,unit,integration,property; allowed 'all four present'
  zstack-cli plan close
  mkdir -p .monows/plans/completed
  git mv "$plan_file" .monows/plans/completed/
  commit 'close the plan' >/dev/null
  rollup "$green"; allowed 'all four present, plan closed'
  rollup ''; refused 'no CI run' ci
  rollup "$skipped"; refused 'every check skipped' ci
  rollup "$red"; refused 'red CI' ci
  rollup "$waiting"; refused 'CI still running' ci
  echo 'ready, and more' >app.txt
  commit 'change the app after the verdict' >/dev/null
  rollup "$green"; refused 'code changed after the verdict' review
  # gate refuses to write this line, so it is typed in by hand.
  job output,unit,integration,property
  sed -i.bak 's/ full independent / full same-session /' "$plan_file"
  rm "$plan_file.bak"
  commit 'judge it myself' >/dev/null
  rollup "$green"; refused 'the author judged it' review
  job output,unit,integration,property gate; refused 'only a gate, no full review' review
  job output,unit,property; refused 'no app verify' 'app verify'
  job output,unit,integration; refused 'no formal check' 'formal checks'
  # A second phase nobody judged, and one that was sent back, then blocked and unblocked.
  CLASSES=output,unit,integration,property start merged
  sed -i.bak -e 's/^phase: main$/&\nphase: docs/' -e 's/^p: main .*/&\np: docs 1 output\ttest -e docs.txt/' "$plan_file"
  rm "$plan_file.bak"
  iterate; gate; rollup "$green"; refused 'a phase without a verdict' review
  zstack-cli plan gate docs --verdict REQUEST_CHANGES --mode full --judge independent --judge-model opus --sha "$(git rev-parse HEAD)"
  zstack-cli plan block docs; zstack-cli plan unblock docs; commit 'send docs back' >/dev/null
  rollup "$green"; refused 'a phase that was sent back' review
  # A fix PR has its own plan and needs the verdict and green CI.
  fix=1
  job output; allowed 'a fix PR with a verdict and green CI'
  rollup "$red"; refused 'a fix PR with red CI' ci
  echo 'ready, and more' >app.txt
  commit 'change the app after the verdict' >/dev/null
  rollup "$green"; refused 'a fix PR changed after the verdict' review
  job output
  sed -i.bak 's/ full independent / full same-session /' "$plan_file"
  rm "$plan_file.bak"
  commit 'judge the fix myself' >/dev/null
  rollup "$green"; refused 'a fix PR its author judged' review
  start live; iterate; gate; approve "$(git rev-parse HEAD)"; rollup "$green"; refused 'a fix PR on a run that deploys' until
  ok "allowed with all four, or two for a fix PR, refused without any one of them"
}

# broken NAME FILE FROM TO DIR: the mode NAME must fail on a copy of the tree in DIR with FROM in FILE turned into TO.
broken() {
  local name=$1 file=$2 copy=$5
  mkdir "$copy"
  (cd "$ROOT" && git ls-files -co --exclude-standard cli/src cli/docs cli/package.json models.json skills/poteto | tar cf - -T -) | tar xf - -C "$copy"
  ln -s "$ROOT/cli/node_modules" "$copy/cli/node_modules"
  FROM=$3 TO=$4 perl -0pi -e 's/\Q$ENV{FROM}\E/$ENV{TO}/ or die "nothing to break\n"' "$copy/$file"
  if AUTONOMOUS_RUN_ROOT=$copy bash "$HERE/scripts/ci/test-autonomous-run.sh" "--$name" >"$copy.log" 2>&1; then
    die "--$name passes with '$3' gone from $file"
  fi
  grep -q "^FAIL  $name: " "$copy.log" || die "--$name broke for another reason: $(tail -3 "$copy.log")"
  ok "$(grep "^FAIL  $name: " "$copy.log")"
}
# selftest: one broken rule per line, four at a time.
mode_selftest() {
  local name file from to n=0 failed=0
  while IFS='@' read -r name file from to; do
    broken "$name" "$file" "$from" "$to" "$T/copy$n" &
    n=$((n + 1))
    if [ $((n % 4)) = 0 ]; then for job in $(jobs -p); do wait "$job" || failed=1; done; fi
  done <<'BREAKS'
stop@cli/src/plan/verbs.ts@if (contract?.until !== 'live' ||@if (true ||
stop@skills/poteto/playbooks/autonomous-run.md@0) sh -c "$deploy"@*) sh -c "$deploy"
quiet@cli/src/plan/verbs.ts@if (contract !== null && !approved(plan, 'goal'))@if (contract !== null)
environment@cli/src/plan/verbs.ts@rc === 127@rc === 126
approved@cli/src/plan/verbs.ts@if (changed.length > 0) throw@if (false) throw
stop@cli/src/plan/verbs.ts@for (const ask of ['goal', 'deploy', 'accept'] as const) if (!approved(plan, ask)) throw@for (const ask of ['goal'] as const) if (!approved(plan, ask)) throw
approved@skills/poteto/playbooks/autonomous-run.md@ --onto "origin/$base"@
live@skills/poteto/playbooks/autonomous-run.md@"$live_check" || back@"$live_check" || exit 1
live@skills/poteto/playbooks/autonomous-run.md@"$deploy" || back@"$deploy" || exit 1
live@skills/poteto/playbooks/autonomous-run.md@[ "$now" = "$before" ] && @
live@skills/poteto/playbooks/autonomous-run.md@ && [ "$now" != "$sha" ]@
live@skills/poteto/playbooks/autonomous-run.md@sh -c "$rollback" && now@sh -c "$rollback"; now
live@skills/poteto/playbooks/autonomous-run.md@  4) ;;@  4) exit 1 ;;
limit@skills/poteto/playbooks/autonomous-run.md@[ -r "$plan_file" ] || exit 1@
live@cli/src/plan/verbs.ts@if (rc === 0 && !moved) {@if (true) {
live@cli/src/plan/verbs.ts@if (used !== null) throw@if (false) throw
live@skills/poteto/playbooks/autonomous-run.md@ --start@
limit@skills/poteto/playbooks/autonomous-run.md@-ge 2@-ge 3
merge@cli/src/pr/may-merge.ts@last.judge === 'independent'@last.judge !== null
merge@cli/src/pr/may-merge.ts@last?.mode === 'full'@last !== null
merge@cli/src/pr/may-merge.ts@every((path) => own.includes(path))@every(() => true)
merge@cli/src/pr/may-merge.ts@n.pass === 0 ||@
merge@cli/src/pr/may-merge.ts@c.conclusion === 'SKIPPED' ||@
merge@cli/src/pr/may-merge.ts@status !== 'done'@status === 'changes'
merge@cli/src/pr/may-merge.ts@n.fail > 0 ||@
merge@cli/src/pr/may-merge.ts@|| n.pending > 0@
merge@cli/src/pr/may-merge.ts@!classes.includes('integration')@false
merge@cli/src/pr/may-merge.ts@!classes.some(@false && classes.some(
merge@cli/src/pr/may-merge.ts@if (fix && contract?.until === 'live')@if (false)
merge@cli/src/pr/may-merge.ts@judged.length === 0 || fix)@judged.length === 0)
merge@cli/src/pr/may-merge.ts@judged.length === 0) lacks@judged.length === 0 && !fix) lacks
merge@skills/poteto/playbooks/autonomous-run.md@${fix:+--fix}@--fix
merge@skills/poteto/playbooks/autonomous-run.md@ ${fix:+--fix}@
BREAKS
  for job in $(jobs -p); do wait "$job" || failed=1; done
  return $failed
}

failed=0
for mode in "${run[@]}"; do (OUT=$T/$mode.out; mode_"$mode") & done
for job in $(jobs -p); do wait "$job" || failed=1; done
exit $failed
