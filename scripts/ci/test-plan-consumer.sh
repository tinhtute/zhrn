#!/usr/bin/env bash
# Consumer transcript for zstack-cli plan (plan zhrn-plan-state, R9, task consumer/T2).
# Builds zstack-cli from cli/ on a bare checkout, then in a throwaway consumer repo:
#   install -> plan new -> gate -> close, each committed through the installed hooks,
#   a run contract from draft to closed: lock, phase, gate, answers, may-deploy, live check,
#   a push through pre-push, the refusals without zstack-cli on PATH and with a too-old zstack-cli,
#   high-risk plans judged against the built-in judges and a consumer models.json (R1),
#   pre-push proofs only for the default branch (R2), the CI workflow template (R4),
#   then uninstall with no driver, attribute, hook or template left and git status clean.
# Prints a transcript suitable for the PR body; any missing step fails with FAIL.
# Run: bash scripts/ci/test-plan-consumer.sh
set -euo pipefail

if [ "${1:-}" = "-h" ] || [ "${1:-}" = "--help" ]; then
	sed -n '2,11p' "$0" | sed 's/^# \{0,1\}//'
	exit 0
fi

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# Run from inside a Git hook, the caller's GIT_DIR/GIT_INDEX_FILE would steer
# every git command below into the calling repository.
# shellcheck disable=SC2046
unset $(git -C "$REPO" rev-parse --local-env-vars)

T="$(mktemp -d)"
trap 'rm -rf "$T"' EXIT

die() {
	printf 'FAIL: %s\n' "$*" >&2
	exit 1
}

LAST_OUT=""
# step <expected rc | nonzero> <command...>: prints the command, its output and rc.
step() {
	local want=$1 out rc=0
	shift
	printf '$ %s\n' "$*"
	out=$("$@" 2>&1) || rc=$?
	if [ -n "$out" ]; then
		printf '%s\n' "$out" | sed -e "s#$T#<tmp>#g" -e 's/^/    /'
	fi
	printf '    [rc=%s]\n' "$rc"
	LAST_OUT=$out
	if [ "$want" = nonzero ]; then
		[ "$rc" -ne 0 ] || die "expected a refusal (rc!=0): $*"
	else
		[ "$rc" -eq "$want" ] || die "expected rc=$want, got rc=$rc: $*"
	fi
}

expect_out() { # expect_out <fixed string> <what>
	grep -qF -- "$1" <<<"$LAST_OUT" || die "$2: output lacks '$1'"
}

section() { printf '\n## %s\n' "$*"; }

# ── Build zstack-cli from cli/ ─────────────────────────────────────────────────────
section "build zstack-cli from cli/"
command -v bun >/dev/null || die "bun not on PATH"
mkdir -p "$T/bin"
(cd "$REPO/cli" && bun build src/cli.ts --compile --outfile "$T/bin/zstack-cli" >/dev/null) ||
	die "bun build of cli/src/cli.ts failed"
[ -x "$T/bin/zstack-cli" ] || die "built zstack-cli is not executable"
echo "built: <tmp>/bin/zstack-cli from $(git -C "$REPO" rev-parse --short HEAD)"

# PATH without any zstack-cli: keep every directory that does not hold one.
NOZHRN_PATH=""
IFS=: read -r -a path_dirs <<<"$PATH"
for d in "${path_dirs[@]}"; do
	if [ -n "$d" ] && [ ! -x "$d/zstack-cli" ]; then
		NOZHRN_PATH="${NOZHRN_PATH:+$NOZHRN_PATH:}$d"
	fi
done
export PATH="$T/bin:$NOZHRN_PATH"
command -v git >/dev/null || die "git not on the zstack-cli-free PATH"

# Isolate the consumer from this machine: home, global git config, zstack-cli registry.
export HOME="$T/home" XDG_CONFIG_HOME="$T/config"
mkdir -p "$HOME" "$XDG_CONFIG_HOME"
export GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL="$T/gitconfig"
git config --file "$GIT_CONFIG_GLOBAL" user.name "consumer"
git config --file "$GIT_CONFIG_GLOBAL" user.email "consumer@example.invalid"
git config --file "$GIT_CONFIG_GLOBAL" init.defaultBranch main
git config --file "$GIT_CONFIG_GLOBAL" commit.gpgsign false

nozhrn() { PATH="$NOZHRN_PATH" "$@"; }
mkdir -p "$T/old"
cat >"$T/old/zstack-cli" <<'OLD'
#!/bin/sh
# A zstack-cli from before the plan subcommand: every plan call is unknown.
echo "zstack-cli: unknown command: $1" >&2
exit 2
OLD
chmod +x "$T/old/zstack-cli"
oldzhrn() { PATH="$T/old:$NOZHRN_PATH" "$@"; }

HOOKS="pre-commit prepare-commit-msg commit-msg pre-merge-commit pre-push"
PLAN=.monows/plans/active/demo.md

# ── Consumer repository ─────────────────────────────────────────────────────
section "consumer repository"
C="$T/consumer"
git init -q --bare "$T/remote.git"
git init -q "$C"
cd "$C"
git remote add origin "$T/remote.git"
echo "# consumer" >README.md
git add README.md
git commit -q -m "chore: initial commit"
# The default branch the guard forks from: without origin/<branch> it fails closed (R7).
git push -q origin HEAD:refs/heads/main
echo "consumer at <tmp>/consumer, remote <tmp>/remote.git"

section "zstack-cli install"
step 0 zstack-cli install
# After install: the installer may point core.hooksPath elsewhere.
HOOK_DIR="$(git rev-parse --path-format=absolute --git-path hooks)"
for h in $HOOKS; do
	[ -x "$HOOK_DIR/$h" ] || die "install: hook $h missing or not executable"
	grep -q 'zstack-cli' "$HOOK_DIR/$h" || die "install: hook $h does not call zstack-cli"
done
grep -q 'zstack-cli plan guard' "$HOOK_DIR/pre-commit" || die "install: pre-commit does not call zstack-cli plan guard"
echo "hooks: $HOOKS (all executable, all call zstack-cli)"
step 0 grep -n 'merge=zhrn-plan' .gitattributes
expect_out '.monows/plans/**/*.md merge=zhrn-plan' ".gitattributes"
step 0 git config --get merge.zhrn-plan.driver
[ "$LAST_OUT" = 'zstack-cli plan merge %O %A %B %P' ] || die "merge driver is '$LAST_OUT'"
step 0 git config --get merge.zhrn-plan.name

section "R4: install writes the CI workflow template"
CI=.github/workflows/zhrn-plan-guard.yml
[ -f "$CI" ] || die "R4: install did not write $CI"
step 0 grep -n 'pull_request\|zstack-cli plan guard --range' "$CI"
expect_out 'pull_request:' "R4: the template runs on pull requests"
expect_out 'zstack-cli plan guard --range "$base..$PR_HEAD"' "R4: the template guards the pull-request range"

section "plan new, committed through the hooks"
step 0 zstack-cli plan new demo --lane tiny --phase build --classes output --proof 'test -f README.md'
[ -f "$PLAN" ] || die "plan new did not create $PLAN"
step 0 sed -n '1,/^---$/p' "$PLAN"
step 0 git add "$PLAN"
step 0 git commit -m "feat: start the demo plan"

section "gate build"
step 0 zstack-cli plan gate build --verdict APPROVED --mode gate --judge same-session --judge-model test-model
step 0 git add "$PLAN"
step 0 git commit -m "feat: gate the demo build phase"
step 0 git log -1 --format=%B
expect_out 'Plan: demo phase: build' "prepare-commit-msg trailer"
step 0 zstack-cli plan status

section "close"
step 0 zstack-cli plan close
grep -q '^close: [0-9a-f]\{40\}$' "$PLAN" || die "close: no close line in $PLAN"
step 0 git add "$PLAN"
step 0 git commit -m "feat: close the demo plan"

section "push through pre-push"
step 0 git push -q origin HEAD:refs/heads/main

# ── A run contract, until live ──────────────────────────────────────────────
RUN=.monows/plans/active/ship.md
# run_commit <trailer phase> <message>: commits the plan through the hooks and checks the trailer.
run_commit() {
	step 0 git add -A .monows/plans
	step 0 git commit -q -m "$2"
	local body
	body=$(git log -1 --format=%B) || die "git log failed"
	grep -qxF "Plan: ship phase: $1" <<<"$body" || die "the commit '$2' has no trailer for $1"
}

section "contract: draft, then lock"
step 0 zstack-cli plan new ship --lane tiny
expect_out 'draft: ship' "new without a phase"
cat >>"$RUN" <<'GOAL'

## Goal
- outcome: the notes are live
- requirements:
  - R1: the readme is there | acceptance: `<command>` | source: owner

## Log
GOAL
run_commit goal "docs: draft the ship plan"
LOCK=(zstack-cli plan lock --plan ship --until live --decides owner --accepts client --by owner)
step 1 "${LOCK[@]}"
expect_out 'leftover <...>' "lock refuses a placeholder"
sed -i.bak 's/`<command>`/`test -f README.md`/' "$RUN" && rm "$RUN.bak"
step 1 "${LOCK[@]}"
HASH=$(sed -n 's/^hash: //p' <<<"$LAST_OUT")
[ -n "$HASH" ] || die "lock without --confirm prints no hash"
if grep -q '^until: ' "$RUN"; then die "lock wrote the contract without --confirm"; fi
step 0 "${LOCK[@]}" --confirm "$HASH"
run_commit goal "docs: lock the ship plan"

section "contract: a Goal changed after the lock is refused by the hook"
sed -i.bak 's/are live/are gone/' "$RUN" && rm "$RUN.bak"
step 0 git add "$RUN"
step nonzero git commit -m "docs: change the goal"
expect_out 'differ from the contract last confirmed' "changed Goal"
step 0 git restore --staged --worktree "$RUN"

section "contract: phase and gate"
step 1 zstack-cli plan new ship --phase notes --classes output --proof true
expect_out 'acceptance command of R1' "a phase without the acceptance command"
step 0 zstack-cli plan new ship --phase notes --classes output --proof 'test -f README.md'
run_commit notes "feat: plan the ship phase"
step 0 zstack-cli plan gate notes --plan ship --verdict APPROVED --mode gate --judge same-session --judge-model test-model
run_commit notes "feat: gate the ship phase"
step 1 zstack-cli plan close --plan ship
expect_out 'the last deploy answer is not a yes' "close before the deploy yes"

section "contract: deploy yes, accept yes, live check, close"
APPROVED="$(git rev-parse HEAD)"
step 1 zstack-cli plan answer deploy yes --plan ship --by agent --sha "$APPROVED"
expect_out 'deploy is answered by owner, not agent' "agent cannot approve the deploy"
step 0 zstack-cli plan answer deploy yes --plan ship --by owner --sha "$APPROVED"
step 0 zstack-cli plan answer accept yes --plan ship --by client --sha "$APPROVED"
run_commit accept "docs: approve the deploy"
SHIPPED="$(git rev-parse HEAD)"
step 0 zstack-cli plan may-deploy --plan ship --sha "$SHIPPED" --onto origin/main
step 4 zstack-cli plan may-deploy --plan ship --sha "$SHIPPED" --version-cmd "echo $SHIPPED"
echo "extra" >extra.txt
step 0 git add extra.txt
step 0 git commit -q -m "docs: add a file nobody approved"
step 1 zstack-cli plan may-deploy --plan ship --sha "$(git rev-parse HEAD)"
expect_out 'changed after the approval: extra.txt' "a commit nobody approved"
step 1 zstack-cli plan answer live --plan ship --sha "$SHIPPED" --version-cmd "echo $SHIPPED" -- 'test -f no-such-file'
grep -q "^a: live 1 no agent $SHIPPED " "$RUN" || die "a failed live check wrote no 'no'"
step 1 zstack-cli plan close --plan ship
step 1 zstack-cli plan answer live --plan ship --sha "$SHIPPED" --version-cmd "echo $SHIPPED" -- 'test -f README.md'
expect_out 'said no' "a retry after a failed live check"
step 0 zstack-cli plan answer deploy yes --plan ship --by owner --sha "$APPROVED"
step 0 zstack-cli plan may-deploy --plan ship --sha "$SHIPPED" --start
step 1 zstack-cli plan may-deploy --plan ship --sha "$SHIPPED" --start
expect_out 'was started on the last deploy yes' "a second deploy on one yes"
step 0 zstack-cli plan answer live --plan ship --sha "$SHIPPED" --version-cmd "echo $SHIPPED" -- 'test -f README.md'
step 0 zstack-cli plan close --plan ship
mkdir -p .monows/plans/completed
step 0 git mv "$RUN" .monows/plans/completed/ship.md
run_commit close "docs: close the ship plan"
step 0 git push -q origin HEAD:refs/heads/main

section "without zstack-cli on PATH"
echo "notes" >notes.txt
step 0 nozhrn git add notes.txt
step 0 nozhrn git commit -m "docs: add notes"
head_before="$(git rev-parse HEAD)"
printf '\nA body line.\n' >>"$PLAN"
step 0 git add "$PLAN"
step nonzero nozhrn git commit -m "docs: touch the plan without zstack-cli"
expect_out 'install-zstack-cli.sh' "PATH-less refusal names the install command"
[ "$(git rev-parse HEAD)" = "$head_before" ] || die "PATH-less plan commit landed"
step 0 nozhrn git push -q origin HEAD:refs/heads/main

section "zstack-cli in ~/.local/bin but off PATH"
mkdir -p "$HOME/.local/bin"
cp "$T/bin/zstack-cli" "$HOME/.local/bin/zstack-cli"
step nonzero nozhrn git commit -m "docs: touch the plan with zstack-cli off PATH"
# shellcheck disable=SC2016 # the fix line names $PATH literally
expect_out '.local/bin:$PATH' "off-PATH refusal names the PATH fix"
[ "$(git rev-parse HEAD)" = "$head_before" ] || die "off-PATH plan commit landed"
rm -f "$HOME/.local/bin/zstack-cli"

section "too-old zstack-cli (plan --help fails)"
step nonzero oldzhrn zstack-cli plan --help
step nonzero oldzhrn git commit -m "docs: touch the plan with an old zstack-cli"
expect_out 'install-zstack-cli.sh' "too-old refusal names the upgrade command"
[ "$(git rev-parse HEAD)" = "$head_before" ] || die "too-old plan commit landed"
step 0 git restore --staged --worktree "$PLAN"
echo "more" >>notes.txt
step 0 oldzhrn git commit -am "docs: more notes"
step 0 oldzhrn git push -q origin HEAD:refs/heads/main

# ── R1: the high-risk lane in a consumer, judged against the built-in judges ──
# hr_plan <slug>: a branch off main with a new high-risk plan committed through the hooks.
# Its proof appends to $RUNS, so each re-execution can be counted.
RUNS="$T/proof-runs"
: >"$RUNS"
runs() { wc -l <"$RUNS" | tr -d ' '; }
hr_plan() {
	step 0 git checkout -q -b "$1" main
	step 0 zstack-cli plan new "$1" --lane high-risk --phase build --classes output,unit,integration --proof "test -f README.md && echo ran >>$RUNS"
	step 0 git add ".monows/plans/active/$1.md"
	step 0 git commit -m "feat: start the $1 plan"
}
# hr_gate <slug> <judge model> <expected commit rc>: a mode-full independent gate, committed.
hr_gate() {
	step 0 zstack-cli plan gate build --plan "$1" --verdict APPROVED --mode full --judge independent --judge-model "$2"
	step 0 git add ".monows/plans/active/$1.md"
	step "$3" git commit -m "feat: gate the $1 build phase"
}
# hr_drop <slug>: undo a refused gate and go back to main.
hr_drop() {
	step 0 git restore --staged --worktree ".monows/plans/active/$1.md"
	step 0 git checkout -q main
}

section "R1: no models.json at the base, judge model opus (built-in judges)"
step nonzero git cat-file -e main:models.json
hr_plan hr
hr_gate hr opus 0
step 0 zstack-cli plan close --plan hr
step 0 git add .monows/plans/active/hr.md
step 0 git commit -m "feat: close the hr plan"
grep -q '^close: [0-9a-f]\{40\}$' .monows/plans/active/hr.md || die "R1: hr plan has no close line"

section "R2: pre-push skips proofs for a branch that is not the default"
before=$(runs)
step 0 git push origin hr:refs/heads/hr
expect_out 'proof not re-executed (--no-proofs)' "R2: push of a non-default branch"
[ "$(runs)" = "$before" ] || die "R2: the push of branch hr re-ran the proofs ($before -> $(runs) runs)"

section "R2: pre-push re-runs proofs for the default branch"
step 0 git checkout -q main
step 0 git merge -q --ff-only hr
before=$(runs)
step 0 git push origin main:refs/heads/main
if grep -qF 'proof not re-executed' <<<"$LAST_OUT"; then die "R2: the push to main skipped the proofs"; fi
[ "$(runs)" -gt "$before" ] || die "R2: the push to main did not re-run the proofs ($before -> $(runs) runs)"

section "R1: a judge model outside the built-in judges is refused"
hr_plan hr-other
hr_gate hr-other not-a-judge nonzero
expect_out 'judge model not-a-judge is not a judge' "R1: out-of-list judge"
hr_drop hr-other

section "R1: a consumer models.json with judges replaces the built-in list"
printf '{"judges":["sonnet"]}\n' >models.json
step 0 git add models.json
step 0 git commit -m "chore: name the consumer's judges"
step 0 git push -q origin main:refs/heads/main
hr_plan hr-own
hr_gate hr-own opus nonzero
expect_out 'judge model opus is not a judge in models.json: sonnet' "R1: consumer judges replace the built-in list"
step 0 git restore --staged --worktree .monows/plans/active/hr-own.md
hr_gate hr-own sonnet 0
step 0 git checkout -q main

section "R1: a consumer models.json that lists no judges is refused with the edit to make"
printf '{"tiers":{"default":"opus"}}\n' >models.json
step 0 git add models.json
step 0 git commit -m "chore: drop the consumer's judges"
step 0 git push -q origin main:refs/heads/main
hr_plan hr-none
hr_gate hr-none opus nonzero
expect_out 'lists no judges (failed closed)' "R1: models.json without judges"
expect_out '"judges"' "R1: the next action names the judges edit"
if grep -qF 'next: git fetch origin' <<<"$LAST_OUT"; then die "R1: the no-judges refusal still suggests git fetch origin"; fi
hr_drop hr-none

section "zstack-cli uninstall"
step 0 zstack-cli uninstall
for h in $HOOKS; do
	if [ -e "$HOOK_DIR/$h" ] && grep -q 'zstack-cli' "$HOOK_DIR/$h"; then
		die "uninstall: hook $h still calls zstack-cli"
	fi
done
if git config --get-regexp '^merge\.zhrn-plan\.' >/dev/null; then
	die "uninstall: merge.zhrn-plan config left: $(git config --get-regexp '^merge\.zhrn-plan\.')"
fi
if [ -e .gitattributes ] && grep -q 'zhrn-plan' .gitattributes; then
	die "uninstall: .gitattributes still names zhrn-plan"
fi
[ ! -e "$CI" ] || die "R4: uninstall left the unchanged template $CI"
[ ! -e .github ] || die "R4: uninstall left an empty .github directory"
step 0 git status --porcelain
[ -z "$LAST_OUT" ] || die "uninstall: git status not clean"
step 0 git log --oneline

section "R4: an existing file at the template path is left untouched"
E="$T/existing"
git init -q "$E"
cd "$E"
mkdir -p .github/workflows
printf 'name: their own guard\non: push\njobs: {}\n' >"$CI"
git add "$CI"
git commit -q -m "ci: their own workflow"
theirs=$(git hash-object "$CI")
step 0 zstack-cli install
expect_out "kept       $CI (exists; never overwritten)" "R4: install keeps an existing file"
[ "$(git hash-object "$CI")" = "$theirs" ] || die "R4: install changed the existing $CI"
step 0 zstack-cli uninstall
[ "$(git hash-object "$CI")" = "$theirs" ] || die "R4: uninstall changed the existing $CI"
step 0 git status --porcelain
[ -z "$LAST_OUT" ] || die "R4: git status not clean after uninstall with an existing $CI"
echo
echo "PASS: consumer install, new, gate, close, push, a run contract from draft to live, refusals, built-in judges, pre-push proofs, CI template and uninstall"
