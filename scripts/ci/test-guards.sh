#!/usr/bin/env bash
# Fixture tests for the git hooks scripts/install-git-hooks.sh installs and for
# the shell guards in its ZGUARD-CORE block: zhrn plan guard delegation (a stub
# zhrn records its argv), the missing/too-old zhrn refusal, staged secrets, staged
# skills, Bun hollow tests, staleness, install/--force semantics, and the real
# plan guard refusing a self-granted lane lowering or Review-exempt entry. The plan rules
# themselves live in zhrn plan guard; their fixtures are scripts/ci/test-plan-guard.sh.
# Run: bash scripts/ci/test-guards.sh
# shellcheck disable=SC2015,SC2016 # ok() never fails, so "A && ok || bad" is an if/else; backticks in fixtures are literal
set -u
cd "$(dirname "$0")/../.." || exit 1
# Run from inside a Git hook, the caller's GIT_DIR/GIT_INDEX_FILE/... would
# steer every fixture's git command into the calling repository.
# shellcheck disable=SC2046
unset $(git rev-parse --local-env-vars)

GUARD=$(mktemp)
awk '$0=="# ZGUARD-CORE-BEGIN"{on=1;next} $0=="# ZGUARD-CORE-END"{on=0} on' \
	scripts/install-git-hooks.sh > "$GUARD"
for fn in zhrn_plan_usable zhrn_plan_touched zhrn_guard_plan zhrn_guard_staged_commit \
	zhrn_guard_revspec zhrn_guard_bun_hollow_tests zhrn_guard_staged_secrets zhrn_validate_staged_skills; do
	grep -q "^$fn()" "$GUARD" || { echo "FAIL - $fn missing from the guard core"; exit 1; }
done
# shellcheck disable=SC1090
source "$GUARD"

pass=0
fail=0
tmp=$(mktemp -d)
ok() { pass=$((pass + 1)); echo "  ok  - $1"; }
bad() { fail=$((fail + 1)); echo "  FAIL - $1"; }

# CORE: the plan parser is gone from the core; zhrn plan guard owns those rules.
if grep -qE '^(zhuards_guard_plans|zhrn_guard_entries_of_file|zhrn_guard_append_only|zhrn_guard_baseline|zhrn_plan_shape_problems|zhrn_guard_completed_plan_phases_done)\(\)|_active_plan\(\)' "$GUARD"; then
	bad "CORE the shell plan parser must be removed from ZGUARD-CORE"
else
	ok "CORE no shell plan parser is left in ZGUARD-CORE"
fi

gfix() { # <dir> — a repo with identity configured and nothing else
	git -C "$1" init -q
	git -C "$1" config user.email guard@test
	git -C "$1" config user.name guard
	git -C "$1" config commit.gpgsign false
}

# NOZ: PATH without any zhrn, so "zhrn is missing" is real, not assumed.
NOZ=""
while IFS= read -r d; do
	[ -n "$d" ] && [ ! -e "$d/zhrn" ] && NOZ="${NOZ:+$NOZ:}$d"
done <<< "$(printf '%s\n' "$PATH" | tr ':' '\n')"
ZSTUB="$tmp/zbin"
# The stub answers "plan --help" and logs each "plan guard" argv to $ZLOG,
# exiting ZRC_staged / ZRC_range / ZRC_prepare / ZRC_check (default 0). With
# ZSTUB_OLD=1 it answers "plan" like zhrn 0.42.0: unknown command, rc 2. With
# ZSTUB_NOFLAG=1 it refuses --no-proofs with usage rc 2, like zhrn 0.44.0.
mkdir -p "$ZSTUB"
cat > "$ZSTUB/zhrn" <<'EOF'
#!/bin/sh
[ "$1" = plan ] || exit 2
[ -n "${ZSTUB_OLD:-}" ] && { echo "error: unknown command 'plan'" >&2; exit 2; }
[ "$2" = --help ] && exit 0
[ "$2" = guard ] || exit 2
shift 2
printf 'plan guard %s\n' "$*" >> "$ZLOG"
case "$1" in
  --staged) exit "${ZRC_staged:-0}" ;;
  --range) [ -n "${ZSTUB_NOFLAG:-}" ] && [ "$3" = --no-proofs ] && { echo 'usage: zhrn plan guard --range <base>..<head>' >&2; exit 2; }
    exit "${ZRC_range:-0}" ;;
  --trailer) [ "$2" = prepare ] && exit "${ZRC_prepare:-0}"; exit "${ZRC_check:-0}" ;;
esac
exit 2
EOF
chmod +x "$ZSTUB/zhrn"

# REVSPEC: pre-push resolves its range base here (ADR 0009); no base fails closed.
rv=$(mktemp -d)
gfix "$rv"
printf 'seed\n' > "$rv/seed.txt"
git -C "$rv" add -A >/dev/null && git -C "$rv" commit -qm seed
rvbase=$(git -C "$rv" rev-parse HEAD)
printf 'x\n' > "$rv/x.txt"
git -C "$rv" add -A >/dev/null && git -C "$rv" commit -qm one
printf 'y\n' > "$rv/y.txt"
git -C "$rv" add -A >/dev/null && git -C "$rv" commit -qm two
rvhead=$(git -C "$rv" rev-parse HEAD)
rvrev=$( cd "$rv" && ZHRN_BEFORE_SHA="$rvbase" ZHRN_HEAD_SHA="$rvhead" zhrn_guard_revspec push )
[ "$rvrev" = "$(printf '%s\t%s' "$rvbase" "$rvhead")" ] &&
	ok "revspec push resolves the event's before-SHA as the base" ||
	bad "revspec push returned '$rvrev'"
git -C "$rv" branch base "$rvbase"
rvrev=$( cd "$rv" && ZHRN_BASE_REF=base ZHRN_HEAD_SHA="$rvhead" zhrn_guard_revspec pr )
[ "$rvrev" = "$(printf '%s\t%s' "$rvbase" "$rvhead")" ] &&
	ok "revspec pr resolves the merge-base with the base ref" ||
	bad "revspec pr returned '$rvrev'"
rvfc=$( cd "$rv" && ZHRN_BEFORE_SHA="" ZHRN_HEAD_SHA="$rvhead" \
	ZHRN_DEFAULT_BRANCH=origin/does-not-exist zhrn_guard_revspec push 2>&1 )
rvfcrc=$?
[ "$rvfcrc" -ne 0 ] && printf '%s' "$rvfc" | grep -q "FAILED CLOSED" &&
	ok "revspec with no resolvable base fails closed instead of guessing" ||
	bad "revspec must fail closed, exited $rvfcrc (out: $rvfc)"
if ( cd "$rv" && zhrn_guard_revspec bogus ) >/dev/null 2>&1; then
	bad "revspec must reject an unknown event"
else
	ok "revspec rejects an unknown event"
fi
rm -rf "$rv"

# DELEGATE: the hooks hand every plan rule to zhrn plan guard and propagate its
# refusal. A stub zhrn records the argv; with no usable zhrn a change touching
# .monows/plans/ is refused with the install command, any other change passes.
dg="$tmp/dg/w"
git init -q --bare "$tmp/dg/remote.git"
mkdir -p "$dg/scripts"
gfix "$dg"
git -C "$dg" symbolic-ref HEAD refs/heads/master
git -C "$dg" config core.hooksPath "$dg/.git/hooks"
git -C "$dg" remote add origin "$tmp/dg/remote.git"
cp scripts/install-git-hooks.sh "$dg/scripts/"
printf 'node_modules\n' > "$dg/.gitignore"
git -C "$dg" add -A && git -C "$dg" commit -qm "chore: seed" && git -C "$dg" push -q origin master 2>/dev/null
git -C "$dg" symbolic-ref refs/remotes/origin/HEAD refs/remotes/origin/master
( cd "$dg" && bash scripts/install-git-hooks.sh ) >/dev/null 2>&1
dg_all=1
for h in pre-commit prepare-commit-msg commit-msg pre-merge-commit pre-push; do
	[ -x "$dg/.git/hooks/$h" ] && grep -q '^ZHRN_HOOK_SOURCE=' "$dg/.git/hooks/$h" || dg_all=0
done
[ "$dg_all" = 1 ] && ok "INSTALL creates the five hooks, each marked as ours" ||
	bad "INSTALL must create pre-commit, prepare-commit-msg, commit-msg, pre-merge-commit and pre-push"
nz() { ( cd "$dg" && HOME="$tmp/home" PATH="$NOZ" "$@" ) > "$tmp/dg.out" 2>&1; }                     # no zhrn on PATH
zs() { ( cd "$dg" && HOME="$tmp/home" PATH="$ZSTUB:$PATH" ZLOG="$tmp/zlog" "$@" ) > "$tmp/dg.out" 2>&1; } # the stub first on PATH
dg_head() { git -C "$dg" rev-parse HEAD; }
dg_plan() { mkdir -p "$dg/.monows/plans/active" && printf '%s\n' "$1" >> "$dg/.monows/plans/active/p.md"; }
dg_refused() { # <label>: rc != 0, one refusal line naming the install command, HEAD unchanged since $dg_before
	[ "$1" != 0 ] && [ "$(grep -c '^refused: zhrn: ' "$tmp/dg.out")" = 1 ] &&
		grep -qF "next: gh api -H 'Accept: application/vnd.github.raw' repos/tinhtute/zhrn/contents/scripts/install-zhrn.sh | bash" "$tmp/dg.out" && [ "$(dg_head)" = "$dg_before" ]
}

if ( PATH="$NOZ" command -v zhrn ) >/dev/null 2>&1 || ! ( PATH="$NOZ" command -v git ) >/dev/null 2>&1; then
	echo "  SKIP - ABSENT fixtures: no PATH without zhrn but with git could be built; the missing-zhrn rule is NOT tested here"
else
	printf 'b\n' > "$dg/b.txt"
	nz git add -A && nz git commit -qm "chore: b"; rc=$?
	[ "$rc" = 0 ] && ok "ABSENT a commit that touches no plan passes without zhrn" ||
		bad "ABSENT a commit without plans must pass without zhrn: rc=$rc $(tail -3 "$tmp/dg.out")"
	dg_before=$(dg_head)
	dg_plan "# p"
	nz git add -A && nz git commit -qm "feat: plan"; rc=$?
	dg_refused "$rc" && ok "ABSENT a plan commit is refused with the install command on one line" ||
		bad "ABSENT a plan commit without zhrn must be refused: rc=$rc $(tail -3 "$tmp/dg.out")"
	zs env ZSTUB_OLD=1 git commit -qm "feat: plan"; rc=$?
	dg_refused "$rc" && ok "OLD a plan commit with a zhrn lacking plan is refused the same way" ||
		bad "OLD a plan commit with a too-old zhrn must be refused: rc=$rc $(tail -3 "$tmp/dg.out")"
	mkdir -p "$tmp/hz/.local/bin" && cp "$ZSTUB/zhrn" "$tmp/hz/.local/bin/zhrn"
	( cd "$dg" && HOME="$tmp/hz" PATH="$NOZ" git commit -qm "feat: plan" ) > "$tmp/dg.out" 2>&1; rc=$?
	[ "$rc" != 0 ] && [ "$(dg_head)" = "$dg_before" ] &&
		grep -qF 'next: export PATH="$HOME/.local/bin:$PATH"' "$tmp/dg.out" &&
		ok "OFF-PATH a usable ~/.local/bin/zhrn off PATH gets the PATH fix line" ||
		bad "OFF-PATH a plan commit must name the PATH fix: rc=$rc $(tail -3 "$tmp/dg.out")"
	git -C "$dg" reset -q
	printf 'c\n' > "$dg/c.txt"
	zs env ZSTUB_OLD=1 sh -c 'git add c.txt && git commit -qm "chore: c"'; rc=$?
	[ "$rc" = 0 ] && ok "OLD a commit that touches no plan passes with a too-old zhrn" ||
		bad "OLD a commit without plans must pass with a too-old zhrn: rc=$rc $(tail -3 "$tmp/dg.out")"
fi

git -C "$dg" checkout -qb feat
dg_plan "# p feat"
rm -f "$tmp/zlog"
zs sh -c 'git add -A && git commit -qm "feat: plan"'; rc=$?
dg_log=$(cat "$tmp/zlog" 2>/dev/null)
[ "$rc" = 0 ] && [ "$(printf '%s\n' "$dg_log" | sed -n 1p)" = "plan guard --staged" ] &&
	printf '%s\n' "$dg_log" | sed -n 2p | grep -qE '^plan guard --trailer prepare .*COMMIT_EDITMSG$' &&
	printf '%s\n' "$dg_log" | sed -n 3p | grep -qE '^plan guard --trailer check .*COMMIT_EDITMSG$' &&
	[ "$(printf '%s\n' "$dg_log" | grep -c .)" = 3 ] &&
	ok "STUB a commit calls guard --staged, --trailer prepare, --trailer check, in that order" ||
	bad "STUB commit argv: rc=$rc log: $(printf '%s' "$dg_log" | tr '\n' '|')"
# rc 3 is the guard's internal error, e.g. a libc-dependent lane glob (GlobError):
# it blocks like a refusal and is never read as "zhrn missing".
for kz in staged:1 check:1 staged:3; do
	k=${kz%%:*} zrc=${kz#*:}
	dg_before=$(dg_head)
	dg_plan "# p $k $zrc"
	zs env "ZRC_$k=$zrc" sh -c 'git add -A && git commit -qm "feat: refused"'; rc=$?
	[ "$rc" != 0 ] && [ "$(dg_head)" = "$dg_before" ] &&
		ok "STUB guard ($k) rc $zrc refuses the commit" ||
		bad "STUB guard ($k) rc $zrc must refuse the commit: rc=$rc"
	git -C "$dg" checkout -q -- .monows 2>/dev/null; git -C "$dg" reset -q --hard
done

if [ -n "$NOZ" ] && ! ( PATH="$NOZ" command -v zhrn ) >/dev/null 2>&1; then
	dg_before=$(dg_head)
	nz git rm -q .monows/plans/active/p.md && nz git commit -qm "chore: drop plan"; rc=$?
	dg_refused "$rc" && ok "ABSENT deleting a plan counts as touching .monows/plans/" ||
		bad "ABSENT a plan deletion without zhrn must be refused: rc=$rc $(tail -3 "$tmp/dg.out")"
	git -C "$dg" reset -q --hard
fi

dg_before=$(dg_head)
printf 'd\n' > "$dg/d.txt"
zs sh -c 'git add d.txt && git commit -q -m "update stuff" -m "feat: a body line"'; rc=$?
[ "$rc" != 0 ] && grep -q 'Invalid commit message format' "$tmp/dg.out" && [ "$(dg_head)" = "$dg_before" ] &&
	ok "SUBJECT a non-conventional subject is refused even when a body line conforms" ||
	bad "SUBJECT only the subject may satisfy the conventional check: rc=$rc"
git -C "$dg" reset -q --hard; rm -f "$dg/d.txt"

# SUBJECTS: every row of the shared fixture through the commit-msg hook template
# (extracted from scripts/install-git-hooks.sh, never .git/hooks), the list
# cli/tests/unit/plan/trailer.test.ts runs through trailer.ts (plan formal-gate, R3).
awk -v fn="function create_commit_msg_hook() {" 'index($0, fn) == 1 {f=1} f&&/<< .HOOK_EOF.$/{on=1;next} on&&$0=="HOOK_EOF"{exit} on' \
	scripts/install-git-hooks.sh > "$tmp/commit-msg"
sj_n=0 sj_bad=""
while IFS=$'\t' read -r sj_subject sj_verdict || [ -n "$sj_subject" ]; do
	case "$sj_subject" in '#'* | '') continue ;; esac
	sj_n=$((sj_n + 1))
	printf '%s\n' "$sj_subject" > "$tmp/sj.msg"
	zs bash "$tmp/commit-msg" "$tmp/sj.msg"; rc=$?
	if [ "$rc" = 0 ]; then sj_got=accept
	elif grep -q 'Invalid commit message format' "$tmp/dg.out"; then sj_got=refuse
	else sj_got="error rc=$rc: $(tail -1 "$tmp/dg.out")"; fi
	[ "$sj_got" = "$sj_verdict" ] || sj_bad="$sj_bad [$sj_subject: want $sj_verdict, got $sj_got]"
done < scripts/ci/fixtures/conventional-subjects.tsv
[ "$sj_n" -gt 0 ] && [ -z "$sj_bad" ] &&
	ok "SUBJECTS the commit-msg hook gives the fixture verdict on all $sj_n conventional-subjects.tsv rows" ||
	bad "SUBJECTS commit-msg hook vs conventional-subjects.tsv ($sj_n rows):$sj_bad"

# PUSH: one --range <merge-base>..<sha> call per pushed branch ref.
dg_mb=$(git -C "$dg" merge-base origin/master feat)
dg_sha=$(git -C "$dg" rev-parse feat)
rm -f "$tmp/zlog"
zs env ZRC_range=1 git push -q origin feat; rc=$?
[ "$rc" != 0 ] && ! git -C "$tmp/dg/remote.git" rev-parse -q --verify refs/heads/feat >/dev/null &&
	ok "PUSH a refusal from guard --range refuses the push" ||
	bad "PUSH guard --range rc 1 must refuse the push: rc=$rc"
rm -f "$tmp/zlog"
zs git push -q origin feat; rc=$?
[ "$rc" = 0 ] && [ "$(cat "$tmp/zlog" 2>/dev/null)" = "plan guard --range $dg_mb..$dg_sha --no-proofs" ] &&
	[ "$(git -C "$tmp/dg/remote.git" rev-parse refs/heads/feat)" = "$dg_sha" ] &&
	ok "PUSH calls guard --range <merge-base>..<pushed sha> --no-proofs once and pushes" ||
	bad "PUSH argv: rc=$rc log: $(tr '\n' '|' < "$tmp/zlog" 2>/dev/null)"
# NOPROOFS: a zhrn without --no-proofs (usage rc 2) gets the full --range call;
# a refusal is not retried; a push to the default branch always gets the full call.
rm -f "$tmp/zlog"
zs env ZSTUB_NOFLAG=1 git push -q origin feat:refs/heads/feat-old; rc=$?
[ "$rc" = 0 ] && [ "$(tr '\n' '|' < "$tmp/zlog" 2>/dev/null)" = "plan guard --range $dg_mb..$dg_sha --no-proofs|plan guard --range $dg_mb..$dg_sha|" ] &&
	ok "NOPROOFS a zhrn too old for --no-proofs falls back to the full --range call" ||
	bad "NOPROOFS fallback: rc=$rc log: $(tr '\n' '|' < "$tmp/zlog" 2>/dev/null)"
rm -f "$tmp/zlog"
zs env ZRC_range=1 git push -q origin feat:refs/heads/feat-ref; rc=$?
[ "$rc" = 1 ] && [ "$(tr '\n' '|' < "$tmp/zlog" 2>/dev/null)" = "plan guard --range $dg_mb..$dg_sha --no-proofs|" ] &&
	ok "NOPROOFS a refusal under --no-proofs refuses the push without a second call" ||
	bad "NOPROOFS refusal: rc=$rc log: $(tr '\n' '|' < "$tmp/zlog" 2>/dev/null)"
rm -f "$tmp/zlog"
zs env ZHRN_DEFAULT_BRANCH=origin/nope git push -q origin feat:refs/heads/feat-env; rc=$?
[ "$rc" = 0 ] && [ -s "$tmp/zlog" ] && ! grep -q -- '--no-proofs' "$tmp/zlog" &&
	ok "NOPROOFS a default branch with no remote-tracking ref keeps the full call" ||
	bad "NOPROOFS unresolved default: rc=$rc log: $(tr '\n' '|' < "$tmp/zlog" 2>/dev/null)"
rm -f "$tmp/zlog"
zs env ZSTUB_NOFLAG=1 git push -q origin feat:refs/heads/feat-old2; rc=$?
[ "$rc" = 0 ] && ! grep -q '^usage' "$tmp/dg.out" && grep -q 'predates --no-proofs' "$tmp/dg.out" &&
	ok "NOPROOFS the fallback hides the old zhrn's usage text and says why proofs run" ||
	bad "NOPROOFS fallback output: $(tail -3 "$tmp/dg.out")"
if [ -n "$NOZ" ] && ! ( PATH="$NOZ" command -v zhrn ) >/dev/null 2>&1; then
	nz git push -q origin feat:refs/heads/feat2; rc=$?
	[ "$rc" != 0 ] && grep -q '^refused: zhrn: ' "$tmp/dg.out" &&
		! git -C "$tmp/dg/remote.git" rev-parse -q --verify refs/heads/feat2 >/dev/null &&
		ok "ABSENT a pushed range touching .monows/plans/ is refused without zhrn" ||
		bad "ABSENT a plan range push without zhrn must be refused: rc=$rc $(tail -3 "$tmp/dg.out")"
	nz git push -q origin master:refs/heads/side; rc=$?
	[ "$rc" = 0 ] && ok "ABSENT a pushed range with no plan change passes without zhrn" ||
		bad "ABSENT a push without plan changes must pass: rc=$rc $(tail -3 "$tmp/dg.out")"
fi
# An indirect default (a symref, a revision expression, a case-folded name, or
# an override for another remote) is not proof: a dry-run push to master keeps
# the full call; a set, exact default still skips.
git -C "$dg" symbolic-ref refs/remotes/origin/HEAD refs/remotes/origin/master
git -C "$dg" remote add up/stream "$tmp/dg/remote.git"
git -C "$dg" update-ref refs/remotes/up/stream/master "$(git -C "$dg" rev-parse master)"
for d in origin/HEAD 'origin/master~0' origin/MASTER up/stream/master; do
	rm -f "$tmp/zlog"
	zs env ZHRN_DEFAULT_BRANCH="$d" git push -q --dry-run origin feat:refs/heads/master; rc=$?
	[ "$rc" = 0 ] && [ -s "$tmp/zlog" ] && ! grep -q -- '--no-proofs' "$tmp/zlog" &&
		ok "NOPROOFS ZHRN_DEFAULT_BRANCH=$d on a push to master keeps the full call" ||
		bad "NOPROOFS indirect default $d: rc=$rc log: $(tr '\n' '|' < "$tmp/zlog" 2>/dev/null)"
done
# A renamed default can leave the clone's cached origin/HEAD pointing at
# master even after origin/main is fetched. The live remote HEAD decides: a
# push to the new default re-executes proofs; a push to another branch skips.
dg_master=$(git -C "$dg" rev-parse master)
git -C "$tmp/dg/remote.git" update-ref refs/heads/main "$dg_master"
git -C "$tmp/dg/remote.git" symbolic-ref HEAD refs/heads/main
git -C "$dg" update-ref refs/remotes/origin/main "$dg_master"
rm -f "$tmp/zlog"
zs git push -q --dry-run origin feat:refs/heads/main; rc=$?
[ "$rc" = 0 ] && [ -s "$tmp/zlog" ] && ! grep -q -- '--no-proofs' "$tmp/zlog" &&
	ok "NOPROOFS live HEAD=main with stale cached origin/HEAD=master re-executes proofs on a push to main" ||
	bad "NOPROOFS renamed default: rc=$rc log: $(tr '\n' '|' < "$tmp/zlog" 2>/dev/null)"
rm -f "$tmp/zlog"
zs git push -q --dry-run origin feat:refs/heads/renamed-side; rc=$?
[ "$rc" = 0 ] && grep -q -- '--no-proofs' "$tmp/zlog" 2>/dev/null &&
	ok "NOPROOFS live HEAD=main still skips proofs on a push to another branch" ||
	bad "NOPROOFS renamed default, other branch: rc=$rc log: $(tr '\n' '|' < "$tmp/zlog" 2>/dev/null)"
# The URL handed to pre-push is already rewrite-resolved. When a second
# insteadOf rule matches even that URL, ls-remote would query the wrong
# repository, so the default is unproven and proofs stay on.
rw_target="$tmp/dg/rewrite-target.git"
git clone -q --bare "$tmp/dg/remote.git" "$rw_target" 2>/dev/null
git -C "$rw_target" symbolic-ref HEAD refs/heads/master
git -C "$dg" remote set-url origin "$tmp/dg/original.git"
git -C "$dg" config "url.$tmp/dg/remote.git.insteadof" "$tmp/dg/original.git"
git -C "$dg" config "url.$rw_target.insteadof" "$tmp/dg/remote.git"
rm -f "$tmp/zlog"
zs git push -q --dry-run origin feat:refs/heads/main; rc=$?
[ "$rc" = 0 ] && [ -s "$tmp/zlog" ] && ! grep -q -- '--no-proofs' "$tmp/zlog" &&
	ok "NOPROOFS a twice-rewritten push URL keeps the full call" ||
	bad "NOPROOFS chained insteadOf: rc=$rc log: $(tr '\n' '|' < "$tmp/zlog" 2>/dev/null)"
git -C "$dg" config --unset "url.$tmp/dg/remote.git.insteadof"
git -C "$dg" config --unset "url.$rw_target.insteadof"
git -C "$dg" remote set-url origin "$tmp/dg/remote.git"
git -C "$tmp/dg/remote.git" update-ref --no-deref HEAD "$dg_master"
rm -f "$tmp/zlog"
zs git push -q --dry-run origin feat:refs/heads/no-head-side; rc=$?
[ "$rc" = 0 ] && [ -s "$tmp/zlog" ] && ! grep -q -- '--no-proofs' "$tmp/zlog" &&
	ok "NOPROOFS no live remote HEAD symref keeps the full call even on a side-branch push" ||
	bad "NOPROOFS absent live remote HEAD: rc=$rc log: $(tr '\n' '|' < "$tmp/zlog" 2>/dev/null)"
git -C "$tmp/dg/remote.git" symbolic-ref HEAD refs/heads/master
git -C "$dg" remote remove up/stream
# dflt: a branch behind feat on the remote, so a push to it carries a range.
git -C "$tmp/dg/remote.git" update-ref refs/heads/dflt "$(git -C "$dg" rev-parse master)"
git -C "$dg" update-ref refs/remotes/origin/dflt "$(git -C "$dg" rev-parse master)"
rm -f "$tmp/zlog"
zs env ZHRN_DEFAULT_BRANCH=refs/remotes/origin/dflt git push -q --dry-run origin feat:refs/heads/dflt; rc=$?
[ "$rc" = 0 ] && [ -s "$tmp/zlog" ] && ! grep -q -- '--no-proofs' "$tmp/zlog" &&
	ok "NOPROOFS a set default (refs/remotes/origin/dflt) re-executes proofs on a push to it" ||
	bad "NOPROOFS set default: rc=$rc log: $(tr '\n' '|' < "$tmp/zlog" 2>/dev/null)"
rm -f "$tmp/zlog"
zs env ZHRN_DEFAULT_BRANCH=refs/remotes/origin/dflt git push -q --dry-run origin feat:refs/heads/feat-x; rc=$?
[ "$rc" = 0 ] && grep -q -- '--no-proofs' "$tmp/zlog" 2>/dev/null &&
	ok "NOPROOFS a set default skips proofs on a push to another branch" ||
	bad "NOPROOFS set default, other branch: rc=$rc log: $(tr '\n' '|' < "$tmp/zlog" 2>/dev/null)"
# Last of the PUSH fixtures: it moves the remote default branch.
rm -f "$tmp/zlog"
zs git push -q origin feat:refs/heads/master; rc=$?
[ "$rc" = 0 ] && grep -qx "plan guard --range [0-9a-f]*\\.\\.$dg_sha" "$tmp/zlog" 2>/dev/null && ! grep -q -- '--no-proofs' "$tmp/zlog" &&
	ok "NOPROOFS a push to the default branch re-executes proofs (no --no-proofs)" ||
	bad "NOPROOFS default branch: rc=$rc log: $(tr '\n' '|' < "$tmp/zlog" 2>/dev/null)"

# PMC: a merge git commits by itself runs pre-merge-commit, which runs guard --staged.
git -C "$dg" checkout -q master
dg_before=$(dg_head)
rm -f "$tmp/zlog"
zs env ZRC_staged=1 git merge -q --no-ff -m "chore: merge feat" feat; rc=$?
[ "$rc" != 0 ] && [ "$(dg_head)" = "$dg_before" ] && grep -qx 'plan guard --staged' "$tmp/zlog" &&
	ok "PMC a refusal from guard --staged refuses a merge git commits itself" ||
	bad "PMC guard --staged rc 1 must refuse the merge: rc=$rc"
git -C "$dg" merge --abort 2>/dev/null; git -C "$dg" reset -q --hard "$dg_before"
rm -f "$tmp/zlog"
zs git merge -q --no-ff -m "chore: merge feat" feat; rc=$?
[ "$rc" = 0 ] && git -C "$dg" rev-parse -q --verify HEAD^2 >/dev/null && grep -qx 'plan guard --staged' "$tmp/zlog" &&
	ok "PMC a clean merge is guarded by guard --staged and committed" ||
	bad "PMC a clean merge must run guard --staged and commit: rc=$rc $(tail -3 "$tmp/dg.out")"

# ROOT: the first push to an empty remote (no default branch yet) starts its
# range at the empty tree (S2); the missing-zhrn rule applies to it too.
rt="$tmp/rt/w"
git init -q --bare "$tmp/rt/remote.git"
mkdir -p "$rt/scripts"
gfix "$rt"
git -C "$rt" symbolic-ref HEAD refs/heads/master
git -C "$rt" config core.hooksPath "$rt/.git/hooks"
git -C "$rt" remote add origin "$tmp/rt/remote.git"
cp scripts/install-git-hooks.sh "$rt/scripts/"
( cd "$rt" && bash scripts/install-git-hooks.sh ) >/dev/null 2>&1
rt_run() { ( cd "$rt" && HOME="$tmp/home" ZLOG="$tmp/rtlog" "$@" ) > "$tmp/rt.out" 2>&1; }
printf 'seed\n' > "$rt/seed.txt"
rt_run env PATH="$ZSTUB:$PATH" sh -c 'git add -A && git commit -qm "chore: seed"'
rt_sha=$(git -C "$rt" rev-parse HEAD)
: > "$tmp/rtlog"
rt_run env PATH="$ZSTUB:$PATH" git push -q origin master:refs/heads/rootside; rc=$?
[ "$rc" = 0 ] && [ "$(cat "$tmp/rtlog")" = "plan guard --range 4b825dc642cb6eb9a060e54bf8d69288fbee4904..$rt_sha" ] &&
	ok "ROOT a non-default branch to an empty remote keeps the full call (no --no-proofs)" ||
	bad "ROOT non-default first push: rc=$rc argv=$(cat "$tmp/rtlog") $(tail -3 "$tmp/rt.out")"
git -C "$tmp/rt/remote.git" update-ref -d refs/heads/rootside
git -C "$rt" update-ref -d refs/remotes/origin/rootside
: > "$tmp/rtlog"
rt_run env PATH="$ZSTUB:$PATH" git push -q origin master; rc=$?
[ "$rc" = 0 ] && [ "$(cat "$tmp/rtlog")" = "plan guard --range 4b825dc642cb6eb9a060e54bf8d69288fbee4904..$rt_sha" ] &&
	ok "ROOT the first push to an empty remote calls --range from the empty tree" ||
	bad "ROOT first push: rc=$rc argv=$(cat "$tmp/rtlog") $(tail -3 "$tmp/rt.out")"
if ( PATH="$NOZ" command -v zhrn ) >/dev/null 2>&1 || ! ( PATH="$NOZ" command -v git ) >/dev/null 2>&1; then
	echo "  SKIP - ROOT ABSENT fixtures: no PATH without zhrn but with git could be built"
else
	git -C "$rt" update-ref -d refs/remotes/origin/master
	git --git-dir="$tmp/rt/remote.git" update-ref -d refs/heads/master
	rt_run env PATH="$NOZ" git push -q origin master:refs/heads/plain; rc=$?
	[ "$rc" = 0 ] && ok "ROOT ABSENT a root push with no plan change passes without zhrn" ||
		bad "ROOT ABSENT a root push without plans must pass: rc=$rc $(tail -3 "$tmp/rt.out")"
	git -C "$rt" checkout -q --orphan fresh
	mkdir -p "$rt/.monows/plans/active" && printf 'plan\n' > "$rt/.monows/plans/active/p.md"
	rt_run env PATH="$ZSTUB:$PATH" sh -c 'git add -A && git commit -qm "feat: plan"'
	git --git-dir="$tmp/rt/remote.git" update-ref -d refs/heads/plain
	rt_run env PATH="$NOZ" git push -q origin fresh:refs/heads/master; rc=$?
	[ "$rc" != 0 ] && grep -q '^refused: zhrn: ' "$tmp/rt.out" &&
		! git --git-dir="$tmp/rt/remote.git" rev-parse -q --verify refs/heads/master >/dev/null &&
		ok "ROOT ABSENT a root push carrying a plan is refused without zhrn" ||
		bad "ROOT ABSENT a root plan push must be refused: rc=$rc $(tail -3 "$tmp/rt.out")"
fi

# R16: install-git-hooks.sh replaces a stale hook of its own, refuses a
# foreign one, and never swallows that refusal.
hk=$(mktemp -d)
gfix "$hk"
hk_install() { ( cd "$hk" && bash "$OLDPWD/scripts/install-git-hooks.sh" "$@" ) >/dev/null 2>&1; }
# shellcheck disable=SC2119 # hk_install forwards its own arguments, none here
hk_install && [ -x "$hk/.git/hooks/pre-commit" ] &&
	ok "R16 fresh install creates the pre-commit hook" ||
	bad "R16 fresh install did not create the hook"
hk_want=$(shasum "$hk/.git/hooks/pre-commit" | cut -d' ' -f1)
hk_install && [ "$(shasum "$hk/.git/hooks/pre-commit" | cut -d' ' -f1)" = "$hk_want" ] &&
	ok "R16 re-install over a current hook exits 0 and keeps it" ||
	bad "R16 re-install over a current hook failed"
sed -i.bak 's/^zhrn_guard_staged_commit || exit 1$/zhrn_guard_staged_commit || true/' "$hk/.git/hooks/pre-commit"
cmp -s "$hk/.git/hooks/pre-commit" "$hk/.git/hooks/pre-commit.bak" &&
	bad "R16 fixture: the stale edit did not change the installed hook"
hk_install && [ "$(shasum "$hk/.git/hooks/pre-commit" | cut -d' ' -f1)" = "$hk_want" ] &&
	ok "R16 stale zhrn hook is replaced without --force" ||
	bad "R16 stale zhrn hook was kept"
# A hook that names only the pre-rename source variable is foreign now. The
# old name is assembled at run time so this file holds no pre-rename literal.
hk_olde="ZHAR""NESS"
sed -i.bak "s/^ZHRN_HOOK_SOURCE=/${hk_olde}_HOOK_SOURCE=/" "$hk/.git/hooks/pre-commit"
hk_out=$( cd "$hk" && bash "$OLDPWD/scripts/install-git-hooks.sh" 2>&1 )
hk_rc=$?
[ "$hk_rc" -ne 0 ] && printf '%s' "$hk_out" | grep -q 'a foreign pre-commit hook exists' &&
	ok "R16 a hook from before the rename is refused as foreign" ||
	bad "R16 a hook from before the rename expected a foreign refusal, got $hk_rc (out: $hk_out)"
grep -q "^${hk_olde}_HOOK_SOURCE=" "$hk/.git/hooks/pre-commit" &&
	! grep -q '^ZHRN_HOOK_SOURCE=' "$hk/.git/hooks/pre-commit" &&
	ok "R16 a hook from before the rename is left in place" ||
	bad "R16 a hook from before the rename was modified"
printf '#!/bin/sh\necho foreign\n' > "$hk/.git/hooks/pre-commit"
if hk_install; then
	bad "R16 foreign hook must make the installer exit non-zero"
else
	grep -q '^echo foreign$' "$hk/.git/hooks/pre-commit" &&
		ok "R16 foreign hook is refused and left in place" ||
		bad "R16 foreign hook was modified"
fi
# The commit-msg hook from before the zhrn plan guard is ours: replaced
# without --force. A foreign prepare-commit-msg is refused and kept.
printf '#!/bin/bash\n# Commit-msg hook: Validate conventional commit format\nexit 0\n' > "$hk/.git/hooks/commit-msg"
hk_install --force
printf '#!/bin/bash\n# Commit-msg hook: Validate conventional commit format\nexit 0\n' > "$hk/.git/hooks/commit-msg"
hk_install && grep -q '^ZHRN_HOOK_SOURCE=' "$hk/.git/hooks/commit-msg" &&
	ok "R16 the pre-zhrn-plan commit-msg hook is replaced without --force" ||
	bad "R16 the legacy commit-msg hook must be replaced without --force"
printf '#!/bin/sh\necho foreign\n' > "$hk/.git/hooks/prepare-commit-msg"
if hk_install; then
	bad "R16 a foreign prepare-commit-msg hook must make the installer exit non-zero"
else
	grep -q '^echo foreign$' "$hk/.git/hooks/prepare-commit-msg" &&
		ok "R16 a foreign prepare-commit-msg hook is refused and left in place" ||
		bad "R16 a foreign prepare-commit-msg hook was modified"
fi
hk_install --force && grep -q '^ZHRN_HOOK_SOURCE=' "$hk/.git/hooks/prepare-commit-msg" &&
	ok "R16 --force overwrites a foreign hook" ||
	bad "R16 --force must overwrite a foreign hook"
rm -rf "$hk"


# SECRETS: staged value-shaped secrets and secret-bearing filenames are
# rejected by file:line and pattern name; the value itself is never printed.
# The key is assembled at runtime so this file never holds a matching literal.
stmp=$(mktemp -d)
git -C "$stmp" init -q
key="AKIA""IOSFODNN7EXAMPLE"
printf 'aws_key = %s\n' "$key" > "$stmp/app.cfg"
printf 'Pass the token in a header.\n' > "$stmp/doc.md"
cred="u:pw"
printf 'DB=postgres://%s@localhost/db\n' "$cred" > "$stmp/.env.example"
git -C "$stmp" add app.cfg doc.md .env.example
out=$(zhrn_guard_staged_secrets "$stmp" 2>&1); rc=$?
[ "$rc" -ne 0 ] && printf '%s' "$out" | grep -q 'app.cfg:1' &&
	ok "SECRETS staged AWS key rejected by file:line" ||
	bad "SECRETS expected rejection naming app.cfg:1, got rc=$rc: $out"
printf '%s' "$out" | grep -q "$key" &&
	bad "SECRETS output leaked the key value" ||
	ok "SECRETS output does not contain the key value"
printf '%s' "$out" | grep -qE 'doc\.md|\.env\.example' &&
	bad "SECRETS false positive on doc prose or an .example file" ||
	ok "SECRETS prose mentioning token and .example files pass"
git -C "$stmp" rm -q --cached app.cfg
zhrn_guard_staged_secrets "$stmp" >/dev/null 2>&1 &&
	ok "SECRETS clean index accepted" ||
	bad "SECRETS clean index rejected"
printf 'X=1\n' > "$stmp/.env"
git -C "$stmp" add .env
zhrn_guard_staged_secrets "$stmp" 2>&1 | grep -q '\.env' &&
	ok "SECRETS staged .env filename rejected" ||
	bad "SECRETS staged .env not rejected"
git -C "$stmp" rm -q --cached .env
printf '++x\n+++ %s\n' "$key" > "$stmp/plus.txt"
printf 'k=%s\n' "$key" > "$stmp/é.txt"
printf 'bin\000k=%s\n' "$key" > "$stmp/blob.bin"
git -C "$stmp" add plus.txt é.txt blob.bin
out=$(zhrn_guard_staged_secrets "$stmp" 2>&1)
printf '%s' "$out" | grep -q 'plus.txt:2' &&
	ok "SECRETS added line starting ++ scanned with correct line number" ||
	bad "SECRETS ++ line missed or misnumbered: $out"
printf '%s' "$out" | grep -q 'é.txt:1' &&
	ok "SECRETS non-ASCII path scanned" ||
	bad "SECRETS non-ASCII path missed: $out"
printf '%s' "$out" | grep -q 'blob.bin:1' &&
	ok "SECRETS binary blob scanned" ||
	bad "SECRETS binary blob missed: $out"
git -C "$stmp" rm -q --cached plus.txt é.txt blob.bin
printf 'k=%s\n' "$key" > "$stmp/cfg.example"
git -C "$stmp" add cfg.example
zhrn_guard_staged_secrets "$stmp" 2>&1 | grep -q 'cfg.example:1' &&
	ok "SECRETS .example still rejects an AWS key" ||
	bad "SECRETS .example exemption let an AWS key through"
git -C "$stmp" rm -q --cached cfg.example
printf 'k=%s\n' "$key" > "$stmp/err.cfg"
git -C "$stmp" add err.cfg
git -C "$stmp" config diff.algorithm nosuch
zhrn_guard_staged_secrets "$stmp" >/dev/null 2>&1 &&
	bad "SECRETS invalid diff.algorithm made the guard fail open" ||
	ok "SECRETS git error (invalid diff.algorithm) fails closed"
git -C "$stmp" config --unset diff.algorithm
git -C "$stmp" config diff.orderFile "$stmp/nosuch-order"
zhrn_guard_staged_secrets "$stmp" >/dev/null 2>&1 &&
	bad "SECRETS missing diff.orderFile made the guard fail open" ||
	ok "SECRETS git error (missing diff.orderFile) fails closed"
git -C "$stmp" config --unset diff.orderFile
git -C "$stmp" rm -q --cached err.cfg
printf '1\n2\n3\n4\n5\n6\n7\n' > "$stmp/ctx.txt"
git -C "$stmp" add ctx.txt
git -C "$stmp" -c user.name=t -c user.email=t@t commit -qm ctx
printf '1\nX\n3\n4\n5\n6\nk=%s\n' "$key" > "$stmp/ctx.txt"
git -C "$stmp" add ctx.txt
printf '*.txt diff=hide\n' > "$stmp/.git/info/attributes"
git -C "$stmp" config diff.interHunkContext 10
git -C "$stmp" config diff.hide.textconv 'sed s/AKIA/XXXX/'
zhrn_guard_staged_secrets "$stmp" 2>&1 | grep -q 'ctx.txt:7' &&
	ok "SECRETS ignores textconv and interHunkContext; line number exact" ||
	bad "SECRETS textconv/interHunkContext hid or misnumbered the key"
git -C "$stmp" reset -q ctx.txt; rm -f "$stmp/.git/info/attributes"
ln -s ctx.txt "$stmp/link"
git -C "$stmp" add link
git -C "$stmp" -c user.name=t -c user.email=t@t commit -qm link
rm "$stmp/link"; printf 'k=%s\n' "$key" > "$stmp/link"
git -C "$stmp" add link
zhrn_guard_staged_secrets "$stmp" 2>&1 | grep -q 'link:1' &&
	ok "SECRETS symlink replaced by a file (type change) scanned" ||
	bad "SECRETS type change bypassed the scan"
git -C "$stmp" reset -q link
printf 'k=%s\n' "$key" > "$stmp/:(literal)magic.cfg"
git -C "$stmp" add -- ":(literal):(literal)magic.cfg"
zhrn_guard_staged_secrets "$stmp" 2>&1 | grep -q 'magic.cfg:1' &&
	ok "SECRETS filename with pathspec magic scanned literally" ||
	bad "SECRETS pathspec-magic filename bypassed the scan"
printf 'a\n' > "$stmp/old.txt"
git -C "$stmp" add old.txt
git -C "$stmp" -c user.name=t -c user.email=t@t commit -qm base
git -C "$stmp" mv old.txt new.txt
printf 'k=%s\n' "$key" >> "$stmp/new.txt"
git -C "$stmp" add new.txt
zhrn_guard_staged_secrets "$stmp" 2>&1 | grep -q 'new.txt:2' &&
	ok "SECRETS renamed file scanned at its new path" ||
	bad "SECRETS renamed file missed"
rm -rf "$stmp"

# STALE: the installed pre-commit wrapper compares itself with its template
# (failures.md, 2026-09-16). An edited install must block with a re-install hint.
st=$(mktemp -d)
mkdir -p "$st/scripts"
gfix "$st"
git -C "$st" config core.hooksPath "$st/.git/hooks"
cp scripts/install-git-hooks.sh "$st/scripts/"
( cd "$st" && bash scripts/install-git-hooks.sh ) >/dev/null 2>&1
printf 'x\n' > "$st/a.txt"
( cd "$st" && git add -A && git commit -qm "chore: seed" ) >/dev/null 2>&1 &&
	ok "STALE a current wrapper commits" ||
	bad "STALE a current wrapper was rejected"
printf '# local edit\n' >> "$st/.git/hooks/pre-commit"
printf 'y\n' > "$st/a.txt"
st_out=$( cd "$st" && git commit -qam "chore: edit" 2>&1 )
st_rc=$?
[ "$st_rc" -ne 0 ] && printf '%s' "$st_out" | grep -q "install-git-hooks.sh --force" &&
	ok "STALE an edited wrapper is rejected with the re-install command" ||
	bad "STALE an edited wrapper must be rejected (rc $st_rc)"
rm -rf "$st"

# SKILLS: the installed hooks judge every changed SKILL.md as staged, under any
# skill root, with the real validator (a name mismatch is its error; the
# frontmatter-only fallback cannot see one). TMPDIR is private to these runs, so
# a leftover temp dir shows.
sk=$(mktemp -d)
mkdir -p "$sk/w/scripts/ci" "$sk/tmp"
gfix "$sk/w"
git -C "$sk/w" symbolic-ref HEAD refs/heads/master
git -C "$sk/w" config core.hooksPath "$sk/w/.git/hooks"
cp scripts/install-git-hooks.sh "$sk/w/scripts/"
cp scripts/ci/validate-skill.sh "$sk/w/scripts/ci/" && chmod u+w "$sk/w/scripts/ci/validate-skill.sh"
git -C "$sk/w" add -A && git -C "$sk/w" commit -qm "chore: seed"
( cd "$sk/w" && bash scripts/install-git-hooks.sh ) >/dev/null 2>&1
sk_run() { ( cd "$sk/w" && TMPDIR="$sk/tmp" PATH="$ZSTUB:$PATH" ZLOG="$sk/zlog" "$@" ) > "$sk/out" 2>&1; }
sk_write() { # <SKILL.md path> <good|bad> [<extra body line>]
	local n
	n=$(basename "$(dirname "$1")")
	[ "$2" = good ] || n=wrong-name
	mkdir -p "$sk/w/$(dirname "$1")" && printf -- '---\nname: %s\ndescription: Fixture\n---\n\n%s\n' "$n" "${3:-Body}" > "$sk/w/$1"
}
sk_add() { git -C "$sk/w" add -f -- "$@"; }
sk_reset() { git -C "$sk/w" reset -q --hard "$sk_seed" && git -C "$sk/w" clean -qfdx; }
sk_refused() { # <label> <expected output> [<git args>]: the commit is refused for that reason; resets the fixture
	local label="$1" want="$2" before rc
	shift 2
	[ "$#" -gt 0 ] || set -- commit -qm "feat: skill"
	before=$(git -C "$sk/w" rev-parse HEAD)
	sk_run git "$@"; rc=$?
	[ "$rc" != 0 ] && [ "$(git -C "$sk/w" rev-parse HEAD)" = "$before" ] && grep -qF -- "$want" "$sk/out" &&
		ok "SKILLS $label is refused" || bad "SKILLS $label must be refused with '$want': rc=$rc $(tail -3 "$sk/out")"
	sk_reset
}
sk_accepted() { # <label> <expected output> [<git args>]: the commit lands; resets the fixture
	local label="$1" want="$2" before rc
	shift 2
	[ "$#" -gt 0 ] || set -- commit -qm "feat: skill"
	before=$(git -C "$sk/w" rev-parse HEAD)
	sk_run git "$@"; rc=$?
	[ "$rc" = 0 ] && [ "$(git -C "$sk/w" rev-parse HEAD)" != "$before" ] && grep -qF -- "$want" "$sk/out" &&
		ok "SKILLS $label is accepted" || bad "SKILLS $label must be accepted with '$want': rc=$rc $(tail -3 "$sk/out")"
	sk_reset
}
sk_seed=$(git -C "$sk/w" rev-parse HEAD)
for f in skills/cat/one/SKILL.md skills/poteto/SKILL.md .claude/skills/one/SKILL.md skills/cat/kỹ-năng/SKILL.md; do
	sk_write "$f" bad; sk_add "$f"; sk_write "$f" good
	sk_refused "$f staged bad, worktree good" "they must match"
	sk_write "$f" good; sk_add "$f"; sk_write "$f" bad
	sk_accepted "$f staged good, worktree bad" "Checking: $f"
done
f=skills/cat/one/SKILL.md
sk_write "$f" bad; sk_add "$f"; rm -f "$sk/w/$f"
sk_refused "a bad staged skill absent from the worktree" "they must match"
if command -v python3 >/dev/null 2>&1; then
	sk_write "$f" good; mkdir -p "$sk/w/skills/cat/one/references"
	printf '[x](../../two/SKILL.md)\n' > "$sk/w/skills/cat/one/references/a.md"
	sk_add skills; printf 'clean\n' > "$sk/w/skills/cat/one/references/a.md"
	sk_refused "a staged reference with an escaping link, worktree clean" "references/a.md:1 -> ../../two/SKILL.md"
else
	echo "  SKIP - SKILLS escaping-link fixture: python3 is missing"
fi
sk_write scripts/ci/fixtures/bad-skill/SKILL.md bad; sk_add scripts
sk_accepted "the bad fixture under scripts/ci/fixtures/" "No skill files changed"
sk_write skills/cat/one/NOT-SKILL.md bad; sk_add skills
sk_accepted "a file only ending in SKILL.md" "No skill files changed"
# A symlink to a valid skill outside the repository: reading through would pass.
mkdir -p "$sk/out-of-tree/one" "$sk/w/skills/cat/one"
printf -- '---\nname: one\ndescription: Fixture\n---\n' > "$sk/out-of-tree/one/SKILL.md"
ln -s "$sk/out-of-tree/one/SKILL.md" "$sk/w/$f"; sk_add "$f"
sk_refused "a symlinked SKILL.md" "Validation failed: $f"
# The raw blob is judged: a smudge filter that repairs it, or CRLF conversion, changes nothing.
git -C "$sk/w" config filter.repair.smudge "sed 's/wrong-name/one/'"
printf '*.md filter=repair\n' > "$sk/w/.git/info/attributes"
sk_write "$f" bad; sk_add "$f"
sk_refused "a bad staged skill a smudge filter repairs" "they must match"
: > "$sk/w/.git/info/attributes"
git -C "$sk/w" config core.autocrlf true
sk_write "$f" good; sk_add "$f" 2>/dev/null
sk_accepted "a good staged skill with core.autocrlf=true" "Checking: $f"
git -C "$sk/w" config --unset core.autocrlf
# The staged validator wins over the worktree copy; with neither, the
# frontmatter fallback reads the staged file too.
sk_write "$f" good; printf 'echo staged validator; exit 1\n' > "$sk/w/scripts/ci/validate-skill.sh"; sk_add skills scripts
cp scripts/ci/validate-skill.sh "$sk/w/scripts/ci/"
sk_refused "a skill the staged validator rejects" "staged validator"
git -C "$sk/w" rm -q scripts/ci/validate-skill.sh
mkdir -p "$sk/w/skills/cat/one" && printf -- '---\nname: one\n---\n' > "$sk/w/$f"; sk_add "$f"; sk_write "$f" good
sk_refused "a staged skill without a description, no validator" "Missing description: $f"
# git commit <path> judges the temporary index git builds for it, not the real one.
sk_write "$f" good; sk_write skills/poteto/SKILL.md good; sk_add skills
git -C "$sk/w" commit -qm "feat: skills" --no-verify; sk_seed=$(git -C "$sk/w" rev-parse HEAD)
sk_write "$f" good "Edited"; sk_write skills/poteto/SKILL.md bad; sk_add skills
sk_accepted "git commit <path> beside another bad staged skill" "Checking: $f" commit -qm "feat: one" "$f"
sk_write "$f" good 'Defer to: `two`'; sk_write skills/cat/two/SKILL.md good; sk_add skills
sk_refused "git commit <path> deferring to a skill only the real index has" "non-existent skill(s): two" commit -qm "feat: one" "$f"
git -C "$sk/w" rm -q "$f"
sk_accepted "a deleted skill" "No skill files changed"
git -C "$sk/w" mv skills/cat/one skills/cat/renamed
sk_refused "a renamed skill whose name is now wrong" "Validation failed: skills/cat/renamed/SKILL.md"
# Pre-merge-commit: a clean merge bringing in a bad skill.
git -C "$sk/w" checkout -qb side
sk_write skills/poteto/SKILL.md bad; sk_add skills; git -C "$sk/w" commit -qm "feat: bad" --no-verify
git -C "$sk/w" checkout -q master
sk_refused "a merge bringing in a bad skill" "they must match" merge -q --no-ff -m "chore: merge side" side
# A sparse checkout: entries outside the cone are in the index, not the worktree.
sk_write "$f" good 'Defer to: `poteto`'; sk_add skills
git -C "$sk/w" sparse-checkout set --no-cone /scripts/ /skills/cat/ 2>/dev/null
if [ ! -e "$sk/w/skills/poteto" ]; then
	sk_accepted "a skill deferring to one outside the sparse checkout" "Checking: $f"
	sk_refused "a merge bringing in a bad skill outside the sparse checkout" "they must match" merge -q --no-ff -m "chore: merge side" side
else
	echo "  SKIP - SKILLS sparse fixtures: this git made no sparse checkout"
fi
git -C "$sk/w" sparse-checkout disable 2>/dev/null
# Fail closed: an index that cannot be written out (a lost blob), then a git diff
# and a mktemp failure, called directly because an earlier guard trips on those first.
printf 'lost\n' > "$sk/w/lost.txt"; sk_add lost.txt
git -C "$sk/w" commit -qm "chore: lost" --no-verify; sk_lost=$(git -C "$sk/w" rev-parse HEAD:lost.txt)
rm -f "$sk/w/.git/objects/${sk_lost%"${sk_lost#??}"}/${sk_lost#??}"
sk_write "$f" good "Edited"; sk_add "$f"
sk_refused "an index that cannot be written out" "SKILL CHECK FAILED CLOSED: cannot write out the index"
sk_write "$f" bad; sk_add "$f"
git -C "$sk/w" config diff.orderFile "$sk/missing"
sk_run zhrn_validate_staged_skills && bad "SKILLS a git diff failure must fail closed" ||
	{ grep -q "FAILED CLOSED: git diff failed" "$sk/out" && ok "SKILLS a git diff failure fails closed" ||
		bad "SKILLS a git diff failure refused for the wrong reason: $(tail -3 "$sk/out")"; }
git -C "$sk/w" config --unset diff.orderFile
# shellcheck disable=SC2317,SC2329 # the guard calls this mktemp
( mktemp() { return 1; }; sk_run zhrn_validate_staged_skills ) && bad "SKILLS a mktemp failure must fail closed" ||
	{ grep -q "FAILED CLOSED: no temp dir" "$sk/out" && ok "SKILLS a mktemp failure fails closed" ||
		bad "SKILLS a mktemp failure refused for the wrong reason: $(tail -3 "$sk/out")"; }
[ -z "$(ls -A "$sk/tmp")" ] && ok "SKILLS no temp dir is left behind" ||
	bad "SKILLS temp files left behind: $(ls -A "$sk/tmp")"
rm -rf "$sk"

# R7 for Bun tests (Q4/Q5/Q18): every staged range that adds a test()/it()
# with no real assertion is rejected, plan or no plan. The checker parses with
# the TypeScript compiler from cli/node_modules (symlinked into each fixture);
# ZHRN_TEST_TS_ROOT names another dir holding node_modules/typescript.
r7repo=$PWD
r7ts=""
for c in "${ZHRN_TEST_TS_ROOT:-}" "$r7repo/cli" "$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")/cli"; do
	[ -n "$c" ] && [ -f "$c/node_modules/typescript/package.json" ] && { r7ts=$c; break; }
done
r7bun() { # <new body of tests/a.test.ts, or - to edit only src.ts> [<base body>] [nochecker] -> guard rc; output in $r7bunout
	local d rc
	d=$(mktemp -d)
	r7bunout=$(
		cd "$d" && gfix "$d" && mkdir -p cli tests scripts/workflow && printf 'node_modules\n' > .gitignore &&
			ln -s "$r7ts/node_modules" cli/node_modules && printf 'export const x = 1;\n' > src.ts &&
			{ [ "${3:-}" = nochecker ] || cp "$r7repo/scripts/workflow/bun-hollow-tests.ts" scripts/workflow/; } &&
			{ [ -z "${2:-}" ] || printf '%s\n' "$2" > tests/a.test.ts; } &&
			git add -A && git commit -qm base &&
			if [ "$1" = "-" ]; then printf 'export const x = 2;\n' > src.ts; else printf '%s\n' "$1" > tests/a.test.ts; fi &&
			git add -A && zhrn_guard_bun_hollow_tests HEAD : 2>&1
	)
	rc=$?
	rm -rf "$d"
	return $rc
}
r7bun_rejects() { # <label> <body> [<base>]
	if r7bun "$2" "${3:-}"; then bad "R7 bun: $1 must be rejected"
	else printf '%s' "$r7bunout" | grep -q "R7 HOLLOW-PROOF GUARD REJECTED" &&
		printf '%s' "$r7bunout" | grep -qE 'tests/a\.test\.ts:[0-9]+: .* - (callback holds no|no inline callback)' && ok "R7 bun: $1 is rejected" ||
		bad "R7 bun: $1 rejected for the wrong reason: $r7bunout"; fi
}
r7bun_accepts() { # <label> <body> [<base>]
	r7bun "$2" "${3:-}" && ok "R7 bun: $1 is accepted" || bad "R7 bun: $1 must be accepted: $r7bunout"
}
if ! command -v bun >/dev/null 2>&1 || [ -z "$r7ts" ]; then
	echo "  SKIP - R7 bun fixtures: bun or node_modules/typescript is missing (cd cli && bun install); the Bun rule is NOT tested here"
else
	echo "  info - R7 bun fixtures parse with typescript $(sed -n 's/^ *"version": *"\([^"]*\)".*/\1/p' "$r7ts/node_modules/typescript/package.json" | head -1)"
	BT='import { test, it, expect, describe } from "bun:test";'
	r7bun_rejects "an empty body" "$BT
test(\"hollow\", () => {});"
	r7bun_rejects "a bare expect(x)" "$BT
test(\"bare\", () => { expect(1); });"
	r7bun_rejects "a body with no expect" "$BT
test(\"helper\", async () => { const v = await Promise.resolve(1); check(v); });"
	r7bun_rejects "an uncalled matcher" "$BT
test(\"uncalled\", () => { expect(1).toBe; });"
	r7bun_rejects "expect.assertions(0)" "$BT
test(\"zero\", () => { expect.assertions(0); });"
	r7bun_rejects "a callback passed by name" "$BT
test(\"named\", runCase);"
	r7bun_rejects "a hollow it()" "$BT
describe(\"d\", () => { it(\"hollow\", () => {}); });"
	r7bun_rejects "a hollow test.skip" "$BT
test.skip(\"s\", () => {});"
	r7bun_rejects "a hollow test.only" "$BT
test.only(\"o\", () => {});"
	r7bun_rejects "a hollow test.each" "$BT
test.each([1, 2])(\"e %p\", (n) => { void n; });"
	r7bun_rejects "a hollow test.skip.each" "$BT
test.skip.each([1])(\"se %p\", () => {});"
	r7bun_rejects "a hollow test.if" "$BT
test.if(true)(\"if\", () => {});"
	r7bun_rejects "a hollow tagged-template test.each" "$BT
test.each\`
  a
  \${1}
\`(\"tagged \$a\", () => {});"
	r7bun_accepts ".todo forms are ignored" "$BT
test.todo(\"later\");
test.todo(\"later with fn\", () => {});"
	r7bun_accepts "expect(x).toBe(1)" "$BT
test(\"real\", () => { expect(1).toBe(1); });"
	r7bun_accepts "a concise arrow and .not" "$BT
test(\"concise\", () => expect(1).not.toBe(2));"
	r7bun_accepts "expect.assertions(1)" "$BT
test(\"count\", () => { expect.assertions(1); });"
	r7bun_accepts "expect.hasAssertions()" "$BT
test(\"has\", () => { expect.hasAssertions(); });"
	r7bun_accepts "resolves and rejects" "$BT
test(\"res\", async () => { await expect(Promise.resolve(1)).resolves.toBe(1); });
it(\"rej\", async () => { await expect(Promise.reject(new Error(\"x\"))).rejects.toThrow(\"x\"); });"
	r7bun_accepts "an assertion in a nested callback, with .each" "$BT
test.each([[1]])(\"nested %p\", (n) => { for (const v of [n]) [v].forEach((w) => { expect(w).toEqual(1); }); });"
	r7bun_accepts "a pre-existing hollow test beside an unrelated edit" "$BT
test(\"old hollow\", () => {});
test(\"new real\", () => { expect(2).toBe(2); });" "$BT
test(\"old hollow\", () => {});"
	r7bun_rejects "a new hollow test beside a pre-existing one" "$BT
test(\"old hollow\", () => {});
test(\"new hollow\", () => {});" "$BT
test(\"old hollow\", () => {});"
	# A committed range (pre-push / CI shape): <base> <sha> instead of the index.
	r7c=$(mktemp -d)
	r7cout=$(
		cd "$r7c" && gfix "$r7c" && mkdir -p cli tests scripts/workflow && printf 'node_modules\n' > .gitignore &&
			ln -s "$r7ts/node_modules" cli/node_modules && cp "$r7repo/scripts/workflow/bun-hollow-tests.ts" scripts/workflow/ &&
			git add -A && git commit -qm base && printf '%s\n' "$BT" 'it("hollow", () => {});' > tests/b_spec.tsx &&
			git add -A && git commit -qm hollow && zhrn_guard_bun_hollow_tests HEAD~1 HEAD 2>&1
	) && bad "R7 bun: a committed range adding a hollow test must be rejected" ||
		{ printf '%s' "$r7cout" | grep -q "tests/b_spec.tsx:2: " && ok "R7 bun: a committed range adding a hollow test is rejected" ||
			bad "R7 bun: committed range rejected for the wrong reason: $r7cout"; }
	rm -rf "$r7c"
	r7bun - && ok "R7 bun: a range that adds no test is unaffected" ||
		bad "R7 bun: a range that adds no test must pass: $r7bunout"
	if r7bun "$BT
test(\"hollow\", () => {});" "" nochecker; then bad "R7 bun: a test range without the checker must fail closed"
	else printf '%s' "$r7bunout" | grep -q "FAILED CLOSED" && ok "R7 bun: a test range without the checker fails closed" ||
		bad "R7 bun: missing checker rejected for the wrong reason: $r7bunout"; fi
	# End to end: the installed pre-commit hook rejects a hollow test with no plan in the commit.
	bh=$(mktemp -d)
	gfix "$bh"
	git -C "$bh" config core.hooksPath "$bh/.git/hooks"
	mkdir -p "$bh/scripts/workflow" "$bh/cli" "$bh/tests"
	cp scripts/install-git-hooks.sh "$bh/scripts/"
	cp scripts/workflow/bun-hollow-tests.ts "$bh/scripts/workflow/"
	ln -s "$r7ts/node_modules" "$bh/cli/node_modules"
	printf 'node_modules\n' > "$bh/.gitignore"
	( cd "$bh" && bash scripts/install-git-hooks.sh && git add -A && git commit -qm "chore: seed" ) >/dev/null 2>&1
	printf '%s\n' "$BT" 'test("hollow", () => {});' > "$bh/tests/a.test.ts"
	bh_out=$( cd "$bh" && git add -A && git commit -qm "test: hollow" 2>&1 ) &&
		bad "R7 bun: the pre-commit hook must reject a hollow test with no plan" ||
		{ printf '%s' "$bh_out" | grep -q "R7 HOLLOW-PROOF GUARD REJECTED" &&
			ok "R7 bun: the pre-commit hook rejects a hollow test with no plan" ||
			bad "R7 bun: pre-commit rejected for the wrong reason: $bh_out"; }
	printf '%s\n' "$BT" 'test("real", () => { expect(1).toBe(1); });' > "$bh/tests/a.test.ts"
	( cd "$bh" && git add -A && git commit -qm "test: real" ) >/dev/null 2>&1 &&
		ok "R7 bun: the pre-commit hook accepts a real test" ||
		bad "R7 bun: the pre-commit hook must accept a real test"
	rm -rf "$bh"
	# Pre-push runs the Bun guard over the pushed range too,
	# whether or not the range touches a plan.
	bp=$(mktemp -d)
	git init -q --bare "$bp/remote.git"
	mkdir -p "$bp/w"
	gfix "$bp/w"
	git -C "$bp/w" symbolic-ref HEAD refs/heads/master
	git -C "$bp/w" config core.hooksPath "$bp/w/.git/hooks"
	git -C "$bp/w" remote add origin "$bp/remote.git"
	mkdir -p "$bp/w/scripts/workflow" "$bp/w/cli" "$bp/w/tests"
	cp scripts/install-git-hooks.sh "$bp/w/scripts/"
	cp scripts/workflow/bun-hollow-tests.ts "$bp/w/scripts/workflow/"
	ln -s "$r7ts/node_modules" "$bp/w/cli/node_modules"
	printf 'node_modules\n' > "$bp/w/.gitignore"
	( cd "$bp/w" && git add -A && git commit -qm "chore: seed" && git push -q origin master &&
		bash scripts/install-git-hooks.sh ) >/dev/null 2>&1
	git -C "$bp/w" checkout -qb feat
	printf '%s\n' "$BT" 'test("hollow", () => {});' > "$bp/w/tests/a.test.ts"
	( cd "$bp/w" && git add -A && git commit -qm "test: hollow" --no-verify ) >/dev/null 2>&1
	bp_out=$( cd "$bp/w" && git push -q origin feat 2>&1 ) &&
		bad "R7 bun: pre-push must reject a range adding a hollow test" ||
		{ printf '%s' "$bp_out" | grep -q "R7 HOLLOW-PROOF GUARD REJECTED" &&
			! git -C "$bp/remote.git" rev-parse -q --verify refs/heads/feat >/dev/null &&
			ok "R7 bun: pre-push rejects a range adding a hollow test" ||
			bad "R7 bun: pre-push rejected for the wrong reason: $bp_out"; }
	printf '%s\n' "$BT" 'test("real", () => { expect(1).toBe(1); });' > "$bp/w/tests/a.test.ts"
	( cd "$bp/w" && git add -A && git commit -qm "test: real" ) >/dev/null 2>&1
	( cd "$bp/w" && git push -q origin feat ) >/dev/null 2>&1 &&
		ok "R7 bun: pre-push accepts a range whose tests assert" ||
		bad "R7 bun: a range whose tests assert must pass pre-push"
	rm -rf "$bp"
fi

# FIXTURE-ENV: a fixture script re-run as a proof inherits the hook's GIT_DIR
# and GIT_INDEX_FILE. Its throwaway repositories must not reach the caller's.
fe=$(mktemp -d)
fe_state() { git -C "$fe/caller" for-each-ref --format='%(refname) %(objectname)'; git -C "$fe/caller" symbolic-ref HEAD; git -C "$fe/caller" config --get core.bare; git -C "$fe/caller" ls-files -s; }
for s in test-agent-models.sh test-plan-merge.sh test-plan-consumer.sh test-formal-pilot.sh "bench-plan.sh --check effort" "bench-plan.sh --check tokens" bun-check-git-pr; do
	rm -rf "$fe/caller" && git init -q -b master "$fe/caller" &&
		git -C "$fe/caller" -c user.name=t -c user.email=t@t -c commit.gpgsign=false commit -q --allow-empty -m init
	fe_before=$(fe_state)
	if [ "$s" = bun-check-git-pr ]; then
		# The bun tests for the ported check/git/pr subcommands build throwaway repositories.
		(cd cli && GIT_DIR="$fe/caller/.git" GIT_INDEX_FILE="$fe/caller/.git/index" bun test tests/unit/check tests/unit/git tests/unit/pr) > "$fe/$s.out" 2>&1
	else
		# shellcheck disable=SC2086 # $s is a script name plus its arguments
		GIT_DIR="$fe/caller/.git" GIT_INDEX_FILE="$fe/caller/.git/index" bash scripts/ci/$s > "$fe/$s.out" 2>&1
	fi
	fe_rc=$?
	[ "$fe_rc" -eq 0 ] && [ "$(fe_state)" = "$fe_before" ] &&
		ok "FIXTURE-ENV $s under a hook's GIT_DIR leaves the caller repo untouched" ||
		bad "FIXTURE-ENV $s rc=$fe_rc; caller before: $fe_before; after: $(fe_state | tr '\n' ' ')"
done
rm -rf "$fe"

# SELF-GRANT (R6): a change never lowers its own plan's lane or widens the
# Review-exempt paths on its own. The real zhrn plan guard, run from cli/src,
# judges a throwaway repository seeded from scripts/ci/fixtures/self-grant/.
# A refusal is rc 1 with its rule; rc 2 or 3 would be a usage or internal error.
sg="$tmp/sg"
SGFIX="$PWD/scripts/ci/fixtures/self-grant"
SGCLI="$PWD/cli/src/cli.ts"
sgplan=.monows/plans/active/self-grant.md
sgg() { ( cd "$sg" && bun "$SGCLI" plan guard "$@" ) > "$tmp/sg.out" 2>&1; }
sg_widen() { sed 's|^\(- Review-exempt paths: .*\)$|\1, scripts/ci/**|' "$SGFIX/AGENTS.md" > "$sg/AGENTS.md"; }
sg_owner() { printf '%s\n' "- 2026-12-18T00:01:00Z — build — decision — owner 2026-12-18: approve Review-exempt $1" >> "$sg/$sgplan"; }
if ! command -v bun >/dev/null 2>&1; then
	bad "SELF-GRANT needs bun on PATH to run the real zhrn plan guard"
else
	mkdir -p "$sg/.monows/plans/active"
	gfix "$sg"
	# cat, not cp: a copy must be writable even from a read-only checkout.
	cat "$SGFIX/AGENTS.md" > "$sg/AGENTS.md"
	cat "$SGFIX/plan.md" > "$sg/$sgplan"
	git -C "$sg" add -A && git -C "$sg" commit -qm "chore: seed"
	sed 's/^lane: high-risk$/lane: normal/' "$SGFIX/plan.md" > "$sg/$sgplan"
	git -C "$sg" add -A
	sgg --staged; rc=$?
	[ "$rc" = 1 ] && grep -q '^refused: .*lane: changed from high-risk to normal' "$tmp/sg.out" &&
		ok "SELF-GRANT a staged change that lowers its plan's lane is refused" ||
		bad "SELF-GRANT a lowered lane must be refused: rc=$rc $(tail -3 "$tmp/sg.out")"
	git -C "$sg" reset -q --hard
	sg_widen
	git -C "$sg" add -A
	sgg --staged; rc=$?
	[ "$rc" = 1 ] && grep -q '^refused: AGENTS.md Review-exempt: .*scripts/ci/\*\*' "$tmp/sg.out" &&
		ok "SELF-GRANT a staged Review-exempt entry without an owner Log line is refused" ||
		bad "SELF-GRANT a Review-exempt addition without an owner line must be refused: rc=$rc $(tail -3 "$tmp/sg.out")"
	sg_owner cli/bun.lock
	git -C "$sg" add -A
	sgg --staged; rc=$?
	[ "$rc" = 1 ] && grep -q '^refused: AGENTS.md Review-exempt: .*scripts/ci/\*\*' "$tmp/sg.out" &&
		ok "SELF-GRANT an owner line naming another entry does not approve this one" ||
		bad "SELF-GRANT an owner line for another entry must not approve: rc=$rc $(tail -3 "$tmp/sg.out")"
	git -C "$sg" reset -q --hard
	sg_widen
	sg_owner 'scripts/ci/**'
	git -C "$sg" add -A
	sgg --staged; rc=$?
	[ "$rc" = 0 ] && git -C "$sg" diff --cached -- AGENTS.md | grep -q '^+- Review-exempt paths: .*scripts/ci/\*\*' &&
		git -C "$sg" diff --cached -- "$sgplan" | grep -q '^+.* decision — owner .*approve Review-exempt scripts/ci/\*\*' &&
		ok "SELF-GRANT the same entry with an owner decision line in the same change passes" ||
		bad "SELF-GRANT an owner-approved Review-exempt entry must pass: rc=$rc $(tail -3 "$tmp/sg.out")"
	git -C "$sg" reset -q --hard
	printf '\nA prose line that widens nothing.\n' >> "$sg/AGENTS.md"
	git -C "$sg" add -A
	sgg --staged; rc=$?
	[ "$rc" = 0 ] && git -C "$sg" diff --cached --name-only | grep -qx AGENTS.md &&
		git -C "$sg" diff --cached -- AGENTS.md | grep -q '^+A prose line that widens nothing' &&
		ok "SELF-GRANT an AGENTS.md edit that adds no Review-exempt entry passes" ||
		bad "SELF-GRANT an AGENTS.md edit without a new entry must pass: rc=$rc $(tail -3 "$tmp/sg.out")"
	git -C "$sg" reset -q --hard
	sgbase=$(git -C "$sg" rev-parse HEAD)
	sg_widen
	git -C "$sg" add -A && git -C "$sg" commit -qm "chore: widen"
	sgg --range "$sgbase..HEAD"; rc=$?
	[ "$rc" = 1 ] && grep -q '^refused: AGENTS.md Review-exempt: ' "$tmp/sg.out" &&
		ok "SELF-GRANT a committed range that adds a Review-exempt entry is refused" ||
		bad "SELF-GRANT a range adding a Review-exempt entry must be refused: rc=$rc $(tail -3 "$tmp/sg.out")"
	# An owner line approves only "approve Review-exempt <glob>" with <glob> a whole token.
	sg_try() { # <Review-exempt addition> <owner text>: stage both, run the staged guard
		git -C "$sg" reset -q --hard "$sgbase"
		sed "s|^\(- Review-exempt paths: .*\)$|\1, $1|" "$SGFIX/AGENTS.md" > "$sg/AGENTS.md"
		printf '%s\n' "- 2026-12-18T00:01:00Z — build — decision — owner 2026-12-18: $2" >> "$sg/$sgplan"
		git -C "$sg" add -A
		sgg --staged
	}
	for sgcase in '**|approve Review-exempt docs/**|\*\*' 'scripts/ci/**, **, *, ci/**|approve Review-exempt scripts/ci/**|ci/\*\*' \
		'scripts/ci/**|reject Review-exempt scripts/ci/**|scripts/ci/\*\*' 'scripts/ci/**|scripts/ci/** stays under review|scripts/ci/\*\*'; do
		sgadd=${sgcase%%|*}; sgrest=${sgcase#*|}; sgsay=${sgrest%%|*}; sgre=${sgrest#*|}
		sg_try "$sgadd" "$sgsay"; rc=$?
		[ "$rc" = 1 ] && grep -q "^refused: AGENTS.md Review-exempt: R6 SELF-GRANT: adds $sgre to Review-exempt paths" "$tmp/sg.out" &&
			ok "SELF-GRANT adding [$sgadd] is refused under the owner line [$sgsay]" ||
			bad "SELF-GRANT adding [$sgadd] under [$sgsay] must be refused: rc=$rc $(tail -3 "$tmp/sg.out")"
	done
	# Shrinking High-risk or Always-review paths needs "approve removing <glob> from <list> paths".
	git -C "$sg" reset -q --hard "$sgbase"
	sed 's|^- High-risk paths: .*$|- High-risk paths:|' "$SGFIX/AGENTS.md" > "$sg/AGENTS.md"
	git -C "$sg" add -A
	sgg --staged; rc=$?
	[ "$rc" = 1 ] && grep -q '^refused: AGENTS.md High-risk: R6 SELF-GRANT: removes scripts/ci/\*\* from High-risk paths' "$tmp/sg.out" &&
		ok "SELF-GRANT emptying High-risk paths without an owner line is refused" ||
		bad "SELF-GRANT emptying High-risk paths must be refused: rc=$rc $(tail -3 "$tmp/sg.out")"
	printf '%s\n' "- 2026-12-18T00:01:00Z — build — decision — owner 2026-12-18: approve removing scripts/ci/** from High-risk paths" >> "$sg/$sgplan"
	git -C "$sg" add -A
	sgg --staged; rc=$?
	[ "$rc" = 0 ] && git -C "$sg" diff --cached -- AGENTS.md | grep -q '^-- High-risk paths: scripts/ci/\*\*' &&
		ok "SELF-GRANT emptying High-risk paths with the owner's removal line passes" ||
		bad "SELF-GRANT an owner-approved High-risk removal must pass: rc=$rc $(tail -3 "$tmp/sg.out")"
	git -C "$sg" reset -q --hard "$sgbase"
	sed 's|^- Always-review paths: .*$|- Always-review paths: scripts/ci/**|' "$SGFIX/AGENTS.md" > "$sg/AGENTS.md"
	git -C "$sg" add -A
	sgg --staged; rc=$?
	[ "$rc" = 1 ] && grep -q '^refused: AGENTS.md Always-review: R6 SELF-GRANT: removes AGENTS.md from Always-review paths' "$tmp/sg.out" &&
		ok "SELF-GRANT shrinking Always-review paths without an owner line is refused" ||
		bad "SELF-GRANT shrinking Always-review paths must be refused: rc=$rc $(tail -3 "$tmp/sg.out")"
	# Moving a glob from Always-review to High-risk is a removal: zhrn check risk reads only Always-review.
	git -C "$sg" reset -q --hard "$sgbase"
	sed 's|^- Always-review paths: .*$|- Always-review paths: AGENTS.md|' "$SGFIX/AGENTS.md" > "$sg/AGENTS.md"
	git -C "$sg" add -A
	sgg --staged; rc=$?
	[ "$rc" = 1 ] && grep -q '^refused: AGENTS.md Always-review: R6 SELF-GRANT: removes scripts/ci/\*\* from Always-review paths' "$tmp/sg.out" &&
		ok "SELF-GRANT dropping an Always-review glob that High-risk still holds is refused" ||
		bad "SELF-GRANT an Always-review removal High-risk still holds must be refused: rc=$rc $(tail -3 "$tmp/sg.out")"
	# Only the Log line's own marker opens the owner text: an embedded second marker approves nothing.
	sg_try 'scripts/ci/**' 'x'
	git -C "$sg" checkout -q -- "$sgplan"
	printf '%s\n' "- 2026-12-18T00:01:00Z — build — decision — owner note — decision — owner 2026-12-18: approve Review-exempt scripts/ci/**" >> "$sg/$sgplan"
	git -C "$sg" add -A
	sgg --staged; rc=$?
	[ "$rc" = 1 ] && grep -q '^refused: AGENTS.md Review-exempt: R6 SELF-GRANT: adds scripts/ci/\*\* to' "$tmp/sg.out" &&
		ok "SELF-GRANT an undated owner line embedding a second marker does not approve" ||
		bad "SELF-GRANT an embedded owner marker must not approve: rc=$rc $(tail -3 "$tmp/sg.out")"
	# The approval phrase starts the owner text; one trailing period after the glob is read.
	sg_try 'scripts/ci/**' 'I do not approve Review-exempt scripts/ci/**'; rc=$?
	[ "$rc" = 1 ] && grep -q '^refused: AGENTS.md Review-exempt: R6 SELF-GRANT: adds scripts/ci/\*\* to' "$tmp/sg.out" &&
		ok "SELF-GRANT an owner line with words before approve does not approve" ||
		bad "SELF-GRANT words before approve must not approve: rc=$rc $(tail -3 "$tmp/sg.out")"
	sg_try 'scripts/ci/**' 'approve Review-exempt scripts/ci/**.'; rc=$?
	[ "$rc" = 0 ] && git -C "$sg" diff --cached -- AGENTS.md | grep -q '^+- Review-exempt paths: .*scripts/ci/\*\*' &&
		ok "SELF-GRANT one trailing period after the approved glob still approves" ||
		bad "SELF-GRANT a trailing period must still approve: rc=$rc $(tail -3 "$tmp/sg.out")"
	for sgtail in ' ' '  ' "$(printf '\t')"; do
		sg_try 'scripts/ci/**' "approve Review-exempt scripts/ci/**.$sgtail"; rc=$?
		[ "$rc" = 0 ] &&
			ok "SELF-GRANT a trailing period then whitespace still approves" ||
			bad "SELF-GRANT a period then whitespace must still approve: rc=$rc $(tail -3 "$tmp/sg.out")"
	done
	sg_try 'scripts/ci/**' 'approve Review-exempt scripts/ci/**.. '; rc=$?
	[ "$rc" = 1 ] && grep -q '^refused: AGENTS.md Review-exempt: R6 SELF-GRANT: adds scripts/ci/\*\* to' "$tmp/sg.out" &&
		ok "SELF-GRANT two trailing periods then a space do not approve" ||
		bad "SELF-GRANT two trailing periods must not approve: rc=$rc $(tail -3 "$tmp/sg.out")"
	# Tightening is not a removal: Always-review drops a glob High-risk keeps; a list swaps a glob for <prefix>/**.
	git -C "$sg" reset -q --hard "$sgbase"
	sed -e 's|^- Always-review paths: .*$|- Always-review paths: scripts/**, AGENTS.md|' -e 's|^- High-risk paths: .*$|- High-risk paths: scripts/**|' "$SGFIX/AGENTS.md" > "$sg/AGENTS.md"
	git -C "$sg" add -A
	sgg --staged; rc=$?
	[ "$rc" = 0 ] && git -C "$sg" diff --cached -- AGENTS.md | grep -q '^+- High-risk paths: scripts/\*\*$' &&
		ok "SELF-GRANT swapping scripts/ci/** for the broader scripts/** passes" ||
		bad "SELF-GRANT a strictly broader glob must pass: rc=$rc $(tail -3 "$tmp/sg.out")"
	git -C "$sg" reset -q --hard "$sgbase"
	sed -e 's|^- High-risk paths: .*$|- High-risk paths: scripts/c*|' "$SGFIX/AGENTS.md" > "$sg/AGENTS.md"
	git -C "$sg" add -A
	sgg --staged; rc=$?
	[ "$rc" = 1 ] && grep -q '^refused: AGENTS.md High-risk: R6 SELF-GRANT: removes scripts/ci/\*\* from High-risk paths' "$tmp/sg.out" &&
		ok "SELF-GRANT a swap to a glob not of the form <prefix>/** is refused" ||
		bad "SELF-GRANT a non-prefix swap must be refused: rc=$rc $(tail -3 "$tmp/sg.out")"
	# An extglob or brace prefix is never read as broader: <prefix>/x/** -> <prefix>/** is a removal.
	sg_high() { printf '%s\n' '- Always-review paths: scripts/ci/**, AGENTS.md' "- High-risk paths: scripts/ci/**, $1" '- Review-exempt paths: cli/package.json' > "$sg/AGENTS.md"; }
	# The list splits on commas, so {a,b}/x/** is read as {a and b}/x/**: that case exercises the }.
	for sgpre in '+(scripts)' '@(a|b)' '!(x)' '{a,b}'; do
		case $sgpre in '{a,b}') sgrm='b}' ;; *) sgrm=$sgpre ;; esac
		git -C "$sg" reset -q --hard "$sgbase"
		sg_high "$sgpre/x/**"
		git -C "$sg" add -A && git -C "$sg" commit -qm "chore: $sgpre"
		sg_high "$sgpre/**"
		git -C "$sg" add -A
		sgg --staged; rc=$?
		[ "$rc" = 1 ] && grep -qF "refused: AGENTS.md High-risk: R6 SELF-GRANT: removes $sgrm/x/** from High-risk paths" "$tmp/sg.out" &&
			ok "SELF-GRANT a swap to the extglob or brace prefix [$sgpre/**] is refused" ||
			bad "SELF-GRANT an extglob or brace prefix [$sgpre/**] must not count as broader: rc=$rc $(tail -3 "$tmp/sg.out")"
	done
	# A High-risk line added where none was drops the Always-review fallback: each glob it omits is removed.
	sgh="$tmp/sg-high"; mkdir -p "$sgh/.monows/plans/active"; gfix "$sgh"
	cat "$SGFIX/AGENTS-nohigh.md" > "$sgh/AGENTS.md"
	cat "$SGFIX/plan.md" > "$sgh/$sgplan"
	git -C "$sgh" add -A && git -C "$sgh" commit -qm "chore: seed"
	printf '%s\n' '- High-risk paths: nothing/matches' >> "$sgh/AGENTS.md"
	git -C "$sgh" add -A
	( cd "$sgh" && bun "$SGCLI" plan guard --staged ) > "$tmp/sg.out" 2>&1; rc=$?
	[ "$rc" = 1 ] && grep -q '^refused: AGENTS.md High-risk: R6 SELF-GRANT: removes scripts/ci/\*\* from High-risk paths' "$tmp/sg.out" &&
		grep -q '^refused: AGENTS.md High-risk: R6 SELF-GRANT: removes AGENTS.md from High-risk paths' "$tmp/sg.out" &&
		ok "SELF-GRANT a new High-risk line that omits Always-review globs is refused" ||
		bad "SELF-GRANT a new High-risk line must count omitted Always-review globs as removed: rc=$rc $(tail -3 "$tmp/sg.out")"
	printf '%s\n' "- 2026-12-18T00:01:00Z — build — decision — owner 2026-12-18: approve removing scripts/ci/** from High-risk paths" \
		"- 2026-12-18T00:01:01Z — build — decision — owner 2026-12-18: approve removing AGENTS.md from High-risk paths" >> "$sgh/$sgplan"
	git -C "$sgh" add -A
	( cd "$sgh" && bun "$SGCLI" plan guard --staged ) > "$tmp/sg.out" 2>&1; rc=$?
	[ "$rc" = 0 ] && git -C "$sgh" diff --cached -- AGENTS.md | grep -q '^+- High-risk paths: nothing/matches' &&
		ok "SELF-GRANT a new High-risk line with the owner's removal lines passes" ||
		bad "SELF-GRANT an owner-approved new High-risk line must pass: rc=$rc $(tail -3 "$tmp/sg.out")"
	# An AGENTS.md absent at the base widens nothing: a first add passes, unborn HEAD or not.
	for sgfirst in unborn history; do
		sgf="$tmp/sg-$sgfirst"; mkdir -p "$sgf"; gfix "$sgf"
		[ "$sgfirst" = history ] && git -C "$sgf" commit -q --allow-empty -m "chore: seed"
		sed 's|^\(- Review-exempt paths: .*\)$|\1, scripts/ci/**|' "$SGFIX/AGENTS.md" > "$sgf/AGENTS.md"
		git -C "$sgf" add AGENTS.md
		( cd "$sgf" && bun "$SGCLI" plan guard --staged ) > "$tmp/sg.out" 2>&1; rc=$?
		[ "$rc" = 0 ] && git -C "$sgf" diff --cached --name-only | grep -qx AGENTS.md &&
			ok "SELF-GRANT a first AGENTS.md ($sgfirst) is not a widening" ||
			bad "SELF-GRANT a first AGENTS.md ($sgfirst) must pass: rc=$rc $(tail -3 "$tmp/sg.out")"
	done
fi

# TRIP: each validator has a committed bad fixture that must make it fail.
vs_out=$(bash scripts/ci/validate-skill.sh scripts/ci/fixtures/bad-skill/SKILL.md 2>&1)
vs_rc=$?
[ "$vs_rc" -ne 0 ] && printf '%s' "$vs_out" | grep -q "they must match" &&
	ok "TRIP validate-skill fails on a name/directory mismatch" ||
	bad "TRIP validate-skill must fail on its bad fixture (rc $vs_rc)"

# NEST: the suite run from a real pre-commit hook (as proof replay does) must
# leave the calling repository's HEAD, index and config untouched. `commit -a`
# hands the hook an absolute GIT_INDEX_FILE (a plain commit's is relative and
# harmless). The nested run skips this block so it does not recurse.
if [ -z "${ZHRN_GUARDS_NESTED:-}" ]; then
	nest=$(mktemp -d)
	gfix "$nest"
	git -C "$nest" config user.email outer@test
	git -C "$nest" config core.hooksPath "$nest/.git/hooks"
	printf '#!/bin/sh\nZHRN_GUARDS_NESTED=1 bash "%s/scripts/ci/test-guards.sh" > "%s/log" 2>&1\n' \
		"$PWD" "$nest" > "$nest/.git/hooks/pre-commit"
	chmod +x "$nest/.git/hooks/pre-commit"
	nest_cfg=$(git -C "$nest" config --local --list)
	printf 'x\n' > "$nest/a.txt"
	git -C "$nest" add a.txt
	if git -C "$nest" commit -qam outer >/dev/null 2>&1; then
		[ "$(git -C "$nest" rev-list --count HEAD)" = 1 ] &&
			[ "$(git -C "$nest" ls-files)" = a.txt ] &&
			[ -z "$(git -C "$nest" status --porcelain -- . ':!log')" ] &&
			[ "$(git -C "$nest" config --local --list)" = "$nest_cfg" ] &&
			ok "NEST suite inside a pre-commit hook leaves the caller's repo untouched" ||
			bad "NEST suite inside a pre-commit hook changed the caller's HEAD/index/config"
	else
		bad "NEST suite inside a pre-commit hook failed (log: $(tail -3 "$nest/log" 2>/dev/null))"
	fi
	rm -rf "$nest"
fi

# WT: the installer must work from a linked worktree, where .git is a file.
wt=$(mktemp -d); INSTALLER="$PWD/scripts/install-git-hooks.sh"
if git init -q "$wt/main" && git -C "$wt/main" -c user.name=t -c user.email=t@t commit -q --allow-empty -m "chore: init" &&
	git -C "$wt/main" worktree add -q "$wt/linked" 2>/dev/null &&
	(cd "$wt/linked" && bash "$INSTALLER" --force >/dev/null 2>&1) &&
	[ -x "$wt/main/.git/hooks/pre-commit" ]; then
	ok "WT installer runs from a linked worktree and writes the common hooks dir"
else
	bad "WT installer failed from a linked worktree"
fi
rm -rf "$wt"

rm -rf "$tmp" "$GUARD"
echo
echo "guards: $pass passed, $fail failed"
[ "$fail" -eq 0 ]