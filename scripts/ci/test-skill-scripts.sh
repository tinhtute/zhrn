#!/usr/bin/env bash
# Fixture tests for skill scripts: one hit and one miss case per script.
# Run: bash scripts/ci/test-skill-scripts.sh
# SKILL_SCRIPTS_ROOT points at an alternate tree holding skills/ (mutation checks).
set -euo pipefail
here=$(cd "$(dirname "$0")/../.." && pwd)
root=${SKILL_SCRIPTS_ROOT:-$here}
# Run from inside a Git hook, the caller's GIT_* would steer fixture repos.
# shellcheck disable=SC2046
unset $(git rev-parse --local-env-vars)

tmp=$(mktemp -d)
cleanup() { if command -v trash >/dev/null 2>&1; then trash "$tmp" 2>/dev/null || true; else rm -rf "${tmp:?}"; fi; }
trap cleanup EXIT
perl "$here/scripts/ci/bundle.pl" unpack "$here/scripts/ci/fixtures/skills.bundle" "$tmp/fx"
fx="$tmp/fx/skill-scripts"

pass=0
fail=0
ok() { pass=$((pass + 1)); echo "  ok  - $1"; }
bad() { fail=$((fail + 1)); echo "  FAIL - $1"; }

out=""
rc=0
run() { rc=0; out=$("$@" 2>&1) || rc=$?; }
expect() { # <name> <want-rc>
	if [ "$rc" -eq "$2" ]; then ok "$1 (rc=$rc)"; else bad "$1: want rc=$2, got rc=$rc: $out"; fi
}

lint="$root/skills/reason/sharpen/scripts/lint-prompt.sh"
ghs="$root/skills/tools/librarian/scripts/gh-search.sh"
fetch="$root/skills/tools/read/scripts/fetch.sh"
digest="$root/skills/stages/retro/scripts/session-digest.py"

# lint-prompt.sh
run bash "$lint" "$fx/bad-prompt.txt"
expect "lint-prompt hit: missing slots" 1
case "$out" in *"Instruments: missing"*) ok "lint-prompt names the missing slot" ;; *) bad "lint-prompt output: $out" ;; esac
run bash "$lint" "$fx/good-prompt.txt"
expect "lint-prompt miss: complete prompt" 0
run bash "$lint" --lens bogus "$fx/good-prompt.txt"
expect "lint-prompt usage: bad lens" 2

# gh-search.sh, offline usage only
run bash "$ghs"
expect "gh-search usage: no command" 2
run bash "$ghs" bogus
expect "gh-search usage: unknown command" 2

# fetch.sh, offline usage only
run bash "$fetch"
if [ "$rc" -ne 0 ]; then ok "fetch usage: no URL (rc=$rc)"; else bad "fetch accepted no URL"; fi
case "$out" in *Usage*) ok "fetch usage message printed" ;; *) bad "fetch usage message missing: $out" ;; esac

# fetch.sh against stubs: a challenge page longer than a pipe buffer is rejected too.
mkdir -p "$tmp/stub"
printf '#!/bin/sh\nexit 1\n' > "$tmp/stub/python3"
printf '#!/bin/sh\n' > "$tmp/stub/sleep"
printf '#!/bin/sh\necho "Just a moment..."\nseq 60000\n' > "$tmp/stub/curl"
chmod +x "$tmp/stub/"*
run env PATH="$tmp/stub:$PATH" bash "$fetch" --use-proxy https://example.com
expect "fetch rejects a long bot-challenge page" 1

# session-digest.py
run python3 -I "$digest" "$fx/session.jsonl"
expect "session-digest hit: fixture log" 0
case "$out" in *"Bash: boom"*) ok "session-digest reports the errored result" ;; *) bad "session-digest output: $out" ;; esac
: > "$tmp/empty.jsonl"
run python3 -I "$digest" "$tmp/empty.jsonl"
expect "session-digest miss: empty log" 0
case "$out" in *"tool calls: 0"*) ok "session-digest empty log counts zero" ;; *) bad "session-digest empty output: $out" ;; esac
run python3 -I "$digest" no-such-session-id
expect "session-digest usage: unknown session" 1
# session-digest.py --signals: one line per errored result, repeated call (x3+), and gh pr merge
tu() { printf '{"type":"assistant","message":{"content":[{"type":"tool_use","id":"%s","name":"Bash","input":{"command":"%s"}}]}}\n' "$1" "$2"; }
tres() { printf '{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"%s","content":"%s","is_error":%s}]}}\n' "$1" "$2" "$3"; }
{
	tu e1 "make"; tres e1 "boom" true
	for i in 1 2 3; do tu "r$i" "cargo test"; tres "r$i" "ok" false; done
	tu m1 "gh pr merge 281 --merge"; tres m1 "merged" false
} > "$tmp/signals.jsonl"
run python3 -I "$digest" --signals "$tmp/signals.jsonl"
expect "session-digest --signals hit: exits 0" 0
case "$out" in *"signal: error tool=Bash result=boom"*) ok "session-digest --signals reports the errored result" ;; *) bad "session-digest --signals error line: $out" ;; esac
case "$out" in *"signal: repeat tool=Bash count=3 input="*"cargo test"*) ok "session-digest --signals reports the repeated call" ;; *) bad "session-digest --signals repeat line: $out" ;; esac
case "$out" in *"signal: merge pr=281 command=gh pr merge 281 --merge"*) ok "session-digest --signals reports the merge with its PR" ;; *) bad "session-digest --signals merge line: $out" ;; esac
if [ "$(printf '%s\n' "$out" | grep -vc '^signal: ')" -eq 0 ]; then ok "session-digest --signals prints only signal lines"; else bad "session-digest --signals extra lines: $out"; fi
{
	tu c1 "make"; tres c1 "ok" false
	tu c2 "cargo test"; tres c2 "ok" false
	tu c3 "cargo test"; tres c3 "ok" false
} > "$tmp/clean.jsonl"
run python3 -I "$digest" --signals "$tmp/clean.jsonl"
expect "session-digest --signals miss: clean log exits 0" 0
if [ -z "$out" ]; then ok "session-digest --signals clean log prints nothing"; else bad "session-digest --signals clean output: $out"; fi
run python3 -I "$digest" "$tmp/signals.jsonl"
if grep -q '^signal: ' <<<"$out"; then bad "session-digest default mode printed a signal line: $out"; else ok "session-digest default mode prints no signal lines"; fi
# --since: only records at or after the timestamp count toward any signal
tut() { printf '{"type":"assistant","timestamp":"%s","message":{"content":[{"type":"tool_use","id":"%s","name":"Bash","input":{"command":"%s"}}]}}\n' "$1" "$2" "$3"; }
trest() { printf '{"type":"user","timestamp":"%s","message":{"content":[{"type":"tool_result","tool_use_id":"%s","content":"%s","is_error":%s}]}}\n' "$1" "$2" "$3" "$4"; }
old=2026-11-13T01:00:00.000Z
{
	tut $old o1 "make"; trest $old o1 "boom" true
	for i in 1 2 3; do tut $old "or$i" "cargo test"; trest $old "or$i" "ok" false; done
	tut $old om "gh pr merge 7"; trest $old om "merged" false
} > "$tmp/since.jsonl"
run python3 -I "$digest" --signals --since 2026-11-13T02:00:00Z "$tmp/since.jsonl"
expect "session-digest --since miss: old signals only exits 0" 0
if [ -z "$out" ]; then ok "session-digest --since drops error, repeat and merge before it"; else bad "session-digest --since old output: $out"; fi
cp "$tmp/since.jsonl" "$tmp/since2.jsonl"
{ tut 2026-11-13T02:00:00.000Z n1 "make"; trest 2026-11-13T02:00:00.000Z n1 "fresh" true; } >> "$tmp/since2.jsonl"
run python3 -I "$digest" --signals --since=2026-11-13T02:00:00Z "$tmp/since2.jsonl"
expect "session-digest --since hit: exits 0" 0
if [ "$out" = "signal: error tool=Bash result=fresh" ]; then ok "session-digest --since keeps a record at the timestamp"; else bad "session-digest --since new output: $out"; fi
for v in yesterday 2026-11-13T02:00:00 2026-13-40T99:00:00Z; do
	run python3 -I "$digest" --signals --since "$v" "$tmp/since.jsonl"
	expect "session-digest --since usage: rejects $v" 2
done
run python3 -I "$digest" --since 2026-11-13T02:00:00Z "$tmp/since.jsonl"
expect "session-digest usage: --since without --signals" 2
run python3 -I "$digest" --json --signals "$tmp/signals.jsonl"
expect "session-digest usage: --json with --signals" 2
# exit 1 from a read-only command (no match, files differ) is not a signal; anything else is
{
	tu g1 "grep -n foo a.txt"; tres g1 "Exit code 1" true
	tu g2 "git diff --quiet; rg -n 'a|b' src | head -3"; tres g2 "Exit code 1\\n" true
	tu g3 "make lint"; tres g3 "Exit code 1\\nlint failed" true
	tu g4 "grep -n foo a.txt && make"; tres g4 "Exit code 1\\nmake failed" true
	tu g5 "grep foo missing.txt"; tres g5 "Exit code 2\\nno such file" true
} > "$tmp/readonly.jsonl"
run python3 -I "$digest" --signals "$tmp/readonly.jsonl"
want=$'signal: error tool=Bash result=Exit code 1 lint failed\nsignal: error tool=Bash result=Exit code 1 make failed\nsignal: error tool=Bash result=Exit code 2 no such file'
if [ "$out" = "$want" ]; then ok "session-digest --signals drops read-only exit 1 only"; else bad "session-digest --signals read-only output: $out"; fi
# a failure that only looks read-only is kept (#286): a file operand on a filter,
# find, any redirect (the shell exits 1 when one fails), and a `$(` substitution
{
	tu f1 "wc -l missing.txt"; tres f1 "Exit code 1\\nwc failed" true
	tu f2 "head -3 missing.txt"; tres f2 "Exit code 1\\nhead failed" true
	tu f3 "find /root -name x"; tres f3 "Exit code 1\\nfind failed" true
	tu f4 "echo hi > /etc/nope"; tres f4 "Exit code 1\\nredirect failed" true
	tu f5 "grep foo a 2>/dev/null"; tres f5 "Exit code 1\\nredirected grep" true
	tu f6 'grep -n x $(echo list)'; tres f6 "Exit code 1\\nsubstitution" true
} > "$tmp/readonly-fail.jsonl"
run python3 -I "$digest" --signals "$tmp/readonly-fail.jsonl"
for want in "wc failed" "head failed" "find failed" "redirect failed" "redirected grep" "substitution"; do
	case "$out" in *"signal: error tool=Bash result=Exit code 1 $want"*) ok "session-digest --signals keeps exit 1: $want" ;; *) bad "session-digest --signals dropped exit 1 ($want): $out" ;; esac
done
# a record without a timestamp (stream-json) still counts under --since
{ tu nt1 "make"; tres nt1 "untimed" true; } > "$tmp/untimed.jsonl"
run python3 -I "$digest" --signals --since 2026-11-13T02:00:00Z "$tmp/untimed.jsonl"
if [ "$out" = "signal: error tool=Bash result=untimed" ]; then ok "session-digest --since counts a record without a timestamp"; else bad "session-digest --since untimed output: $out"; fi
# an empty session id fails instead of falling back to the newest log (#286)
mkdir -p "$tmp/home/w"
sd_slug=$(cd "$tmp/home/w" && pwd -P | sed 's/[^A-Za-z0-9]/-/g')
mkdir -p "$tmp/home/.claude/projects/$sd_slug" && cp "$tmp/signals.jsonl" "$tmp/home/.claude/projects/$sd_slug/s.jsonl"
run bash -c "cd '$tmp/home/w' && HOME='$tmp/home' python3 -I '$digest' --signals"
expect "session-digest no argument: newest log in the sandbox" 0
run bash -c "cd '$tmp/home/w' && HOME='$tmp/home' python3 -I '$digest' --signals ''"
expect "session-digest usage: an empty session id fails" 1
case "$out" in *"empty session id"*) ok "session-digest names the empty session id" ;; *) bad "session-digest empty id output: $out" ;; esac
# repeats key on the exact input: two inputs sharing their first 250 chars, twice each, are no loop
long=$(printf 'x%.0s' $(seq 250))
{ for i in 1 2; do tu "la$i" "echo $long A"; tres "la$i" ok false; tu "lb$i" "echo $long B"; tres "lb$i" ok false; done; } > "$tmp/long.jsonl"
run python3 -I "$digest" --signals "$tmp/long.jsonl"
if [ -z "$out" ]; then ok "session-digest --signals keys repeats on the untruncated input"; else bad "session-digest --signals long-input output: $out"; fi
# the merged PR: stop at a separator (attached or not), see gh after cd &&, unwrap a subshell
{
	tu p1 "gh pr merge --merge && gh pr view 280"; tres p1 ok false
	tu p2 "gh pr merge --merge; gh pr view 281"; tres p2 ok false
	tu p3 "(gh pr merge 11)"; tres p3 ok false
	tu p4 "cd x && gh pr merge 5"; tres p4 ok false
} > "$tmp/merge.jsonl"
run python3 -I "$digest" --signals "$tmp/merge.jsonl"
for want in "pr=? command=gh pr merge --merge && gh pr view 280" "pr=? command=gh pr merge --merge; gh pr view 281" "pr=11 command=(gh pr merge 11)" "pr=5 command=cd x && gh pr merge 5"; do
	case "$out" in *"signal: merge $want"*) ok "session-digest --signals merge $want" ;; *) bad "session-digest --signals merge $want: $out" ;; esac
done

# ── Commands and claims in the skill docs. The real bash blocks run, in throwaway
# clones of local bare remotes only: no network protocol, no user Git config, stub gh.
gitdoc="$root/skills/tools/git/references/workflow.md"
shipdoc="$root/skills/poteto-mode/playbooks/shipping.md"
docs="$tmp/docs"
mkdir -p "$docs/bin"
cat > "$docs/gitconfig" <<'CFG'
[user]
	name = fixture
	email = fixture@example.invalid
[init]
	defaultBranch = main
[pull]
	ff = only
CFG
cat > "$docs/bin/gh" <<'GH'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "$GH_LOG"
GH
cat > "$docs/reject" <<'HOOK'
#!/usr/bin/env bash
echo "fixture policy says no" >&2
exit 1
HOOK
chmod +x "$docs/bin/gh" "$docs/reject"
export GIT_CONFIG_GLOBAL="$docs/gitconfig" GIT_CONFIG_NOSYSTEM=1 GIT_ALLOW_PROTOCOL=file GIT_TERMINAL_PROMPT=0 LC_ALL=C GH_LOG="$docs/gh.log"
unset TO_BRANCH

has() { # <name> <text> <wanted substring>
	case "$2" in *"$3"*) ok "$1" ;; *) bad "$1: no '$3' in: $2" ;; esac
}
lacks() { # <name> <text> <unwanted substring>; empty text proves nothing, so it fails
	case "$2" in "") bad "$1: nothing to search" ;; *"$3"*) bad "$1: found '$3' in: $2" ;; *) ok "$1" ;; esac
}
same() { # <name> <got> <want>
	if [ "$2" = "$3" ]; then ok "$1"; else bad "$1: want '$3', got '$2'"; fi
}
flat() { tr -s ' \n' '  ' < "$1"; } # hard-wrapped prose as one line
block() { # <doc> <heading prefix> <outfile>: the first bash block under that heading, or a failure
	awk -v h="$2" 'index($0, h) == 1 { on = 1; next } on && /^#+ / && !code { exit }
		on && /^```bash$/ { code = 1; next } code && /^```$/ { exit } code' "$1" > "$3"
	if [ -s "$3" ]; then ok "${1##*/} has a bash block under '$2'"; else bad "${1##*/}: no bash block under '$2'"; echo 'echo "no block extracted" >&2; exit 99' > "$3"; fi
}
fill() { # <block> <outfile> <sed expression>: substitute the placeholders
	sed "$3" "$1" > "$2"
	if grep -qE '<[a-z]+>|\{[A-Z_]+\}' "$2"; then bad "unfilled placeholder in $2: $(cat "$2")"; fi
}
in_repo() { # <clone> <script>; runs nothing unless the clone is entered
	: > "$GH_LOG"
	run env PATH="$docs/bin:$PATH" bash -c 'cd "$1" && exec bash "$2"' _ "$1" "$2"
}
repo() { # <name>: $r/origin.git, and $r/work on `feature` with "pushed work" pushed and "local work" not
	r="$docs/$1"
	git init -q --bare "$r/origin.git"
	git clone -q "$r/origin.git" "$r/seed" 2>/dev/null
	(cd "$r/seed" && echo base > base.txt && git add base.txt && git commit -qm "base work" && git push -q origin HEAD:main)
	git clone -q "$r/origin.git" "$r/work"
	(cd "$r/work" && git checkout -qb feature && echo one > pushed.txt && git add pushed.txt && git commit -qm "pushed work" \
		&& git push -q origin feature && echo two > local.txt && git add local.txt && git commit -qm "local work")
}
commit_on() { # <clone> <branch> <file> <text>: commit on origin's copy of the branch and push it
	(cd "$1" && git fetch -q origin && git checkout -q -B "$2" "origin/$2" && echo "$4" > "$3" && git add "$3" && git commit -qm "other $3" && git push -q origin "$2")
}
tip() { git -C "$1" rev-parse --verify -q "refs/heads/$2" || echo none; }

# git workflow.md `pr`: a failed fetch or push stops before anything describes the remote branch
# shellcheck disable=SC2016 # literal Markdown heading
block "$gitdoc" '### `pr`' "$docs/pr.sh"
has "workflow pr block is the push block" "$(cat "$docs/pr.sh")" "git push"
pr_stops() { # <name> <git's own error>
	if [ "$rc" -ne 0 ] && [ "$rc" -ne 99 ]; then ok "workflow pr $1: stops (rc=$rc)"; else bad "workflow pr $1: rc=$rc: $out"; fi
	has "workflow pr $1: git's error is visible" "$out" "$2"
	lacks "workflow pr $1: no log of the stale branch" "$out" "pushed work"
	lacks "workflow pr $1: no diff of the stale branch" "$out" "pushed.txt"
}
repo pr-ok
in_repo "$r/work" "$docs/pr.sh"
expect "workflow pr success" 0
has "workflow pr success: prints the remote log" "$out" "local work"
has "workflow pr success: prints the remote diff" "$out" "local.txt"
same "workflow pr success: remote has the branch" "$(tip "$r/origin.git" feature)" "$(tip "$r/work" feature)"
repo pr-reject
cp "$docs/reject" "$r/origin.git/hooks/pre-receive"
in_repo "$r/work" "$docs/pr.sh"
pr_stops "rejected push" "fixture policy says no"
repo pr-nonff
commit_on "$r/seed" feature other.txt theirs
in_repo "$r/work" "$docs/pr.sh"
pr_stops "non-fast-forward push" "non-fast-forward"
repo pr-nofetch
git -C "$r/work" remote set-url --push origin "$r/origin.git"
git -C "$r/work" remote set-url origin "$r/gone.git"
before=$(tip "$r/origin.git" feature)
in_repo "$r/work" "$docs/pr.sh"
pr_stops "failed fetch" "gone.git"
same "workflow pr failed fetch: nothing pushed" "$(tip "$r/origin.git" feature)" "$before"

# git workflow.md `merge`: only a merge the remote accepted exits 0
# shellcheck disable=SC2016 # literal Markdown heading
block "$gitdoc" '### `merge`' "$docs/merge.tpl"
fill "$docs/merge.tpl" "$docs/merge.sh" 's/{TO_BRANCH}/main/g; s/{FROM_BRANCH}/feature/g'
merge_stops() { # <name> <git's own error> <branch that must not move> <its tip before>
	if [ "$rc" -ne 0 ] && [ "$rc" -ne 99 ]; then ok "workflow merge $1: stops (rc=$rc)"; else bad "workflow merge $1: rc=$rc: $out"; fi
	has "workflow merge $1: git's error is visible" "$out" "$2"
	same "workflow merge $1: local $3 not merged into" "$(tip "$r/work" "$3")" "$4"
	same "workflow merge $1: remote main unchanged" "$(tip "$r/origin.git" main)" "$remote"
}
repo merge-ok
in_repo "$r/work" "$docs/merge.sh"
expect "workflow merge success" 0
same "workflow merge success: remote main has the merge" "$(git -C "$r/origin.git" log -1 --format=%s main)" "merge: feature into main"
repo merge-nofetch
git -C "$r/work" remote set-url --push origin "$r/origin.git"
git -C "$r/work" remote set-url origin "$r/gone.git"
remote=$(tip "$r/origin.git" main)
in_repo "$r/work" "$docs/merge.sh"
merge_stops "failed fetch" "gone.git" main "$remote"
repo merge-nocheckout
commit_on "$r/seed" main base.txt theirs
git -C "$r/work" fetch -q origin
git -C "$r/work" branch -q -f main origin/main
echo dirty > "$r/work/base.txt"
remote=$(tip "$r/origin.git" main)
before=$(tip "$r/work" feature)
in_repo "$r/work" "$docs/merge.sh"
merge_stops "failed checkout" "would be overwritten by checkout" feature "$before"
repo merge-nopull
commit_on "$r/seed" main theirs.txt theirs
(cd "$r/work" && git checkout -q main && echo ours > ours.txt && git add ours.txt && git commit -qm "ours" && git checkout -q feature)
remote=$(tip "$r/origin.git" main)
before=$(tip "$r/work" main)
in_repo "$r/work" "$docs/merge.sh"
merge_stops "failed pull" "Not possible to fast-forward" main "$before"
repo merge-conflict
commit_on "$r/seed" main pushed.txt theirs
remote=$(tip "$r/origin.git" main)
in_repo "$r/work" "$docs/merge.sh"
merge_stops "conflict" "CONFLICT" main "$remote"
repo merge-reject
cp "$docs/reject" "$r/origin.git/hooks/pre-receive"
remote=$(tip "$r/origin.git" main)
in_repo "$r/work" "$docs/merge.sh"
if [ "$rc" -ne 0 ] && [ "$rc" -ne 99 ]; then ok "workflow merge rejected push: stops (rc=$rc)"; else bad "workflow merge rejected push: rc=$rc: $out"; fi
has "workflow merge rejected push: git's error is visible" "$out" "fixture policy says no"
same "workflow merge rejected push: remote main unchanged" "$(tip "$r/origin.git" main)" "$remote"
run grep -nE 'git (add|stage) +(-A|--all|-u|\.)([^[:alnum:]_/.-]|$)' "$gitdoc"
expect "workflow.md has no blanket git add" 1

# shipping.md: one merge command, whose method is the base branch's `Merge method`
block "$shipdoc" '## Merge command' "$docs/ship.tpl"
sha=0123456789abcdef0123456789abcdef01234567
repo ship
policy() { # <branch> [AGENTS.md line]: a base branch on the remote
	(cd "$r/seed" && git checkout -q -B "$1" origin/main && printf '%s\n' "# AGENTS.md" "## Unattended Shipping" "- Auto-merge: low-risk" "${@:2}" > AGENTS.md \
		&& git add AGENTS.md && git commit -qm "policy $1" && git push -q origin "$1")
}
(cd "$r/seed" && git fetch -q origin)
policy b-merge "- Merge method: merge"
policy b-squash "- Merge method: squash"
policy b-rebase "- Merge method: rebase"
# shellcheck disable=SC2016 # literal backticks, as in this repository's own line
policy b-annotated '- Merge method: merge (the repo disables GitHub auto-merge, so wait for green with `gh pr checks --watch`, never `gh pr merge --auto`)'
policy b-none
policy b-invalid "- Merge method: octopus"
policy b-near "- Merge method: merge-commit"
policy b-empty "- Merge method:"
policy b-twice "- Merge method: merge" "- Merge method: squash"
# The PR branch says rebase in its own AGENTS.md, committed and checked out: the base must win.
(cd "$r/work" && git fetch -q origin && printf '%s\n' "- Merge method: rebase" > AGENTS.md && git add AGENTS.md && git commit -qm "PR opts itself in")
ship() { # <base> <delete flag or empty>
	fill "$docs/ship.tpl" "$docs/ship.sh" "s/<base>/$1/g; s/<n>/42/g; s/<sha>/$sha/g; s/<delete>/$2/g"
	in_repo "$r/work" "$docs/ship.sh"
}
for c in b-merge:merge b-squash:squash b-rebase:rebase b-annotated:merge b-none:squash; do
	ship "${c%%:*}" --delete-branch
	expect "ship merge, base ${c%%:*}" 0
	same "ship merge, base ${c%%:*}: gh argv in Land" "$(cat "$GH_LOG")" "pr merge 42 --${c#*:} --delete-branch --match-head-commit $sha"
done
ship b-merge ""
same "ship merge: gh argv in step 6" "$(cat "$GH_LOG")" "pr merge 42 --merge --match-head-commit $sha"
for c in "b-invalid:'octopus'" "b-near:'merge-commit'" "b-empty:''" "b-twice:not merge, squash or rebase" "b-gone:b-gone" "main:AGENTS.md"; do
	ship "${c%%:*}" --delete-branch
	expect "ship merge, base ${c%%:*}: stops" 1
	has "ship merge, base ${c%%:*}: says why" "$out" "${c#*:}"
	same "ship merge, base ${c%%:*}: gh never ran" "$(cat "$GH_LOG")" ""
done
commit_on "$r/seed" b-merge AGENTS.md "- Merge method: squash" # changed on the remote only: the clone's origin/b-merge is stale
ship b-merge ""
same "ship merge: a stale origin/<base> is refreshed first" "$(cat "$GH_LOG")" "pr merge 42 --squash --match-head-commit $sha"
git -C "$r/work" remote set-url origin "$r/gone.git"
ship b-merge ""
expect "ship merge, failed fetch: stops" 1
same "ship merge, failed fetch: gh never ran" "$(cat "$GH_LOG")" ""
ship_text=$(flat "$shipdoc")
lacks "shipping.md hard-codes no merge method" "$ship_text" "gh pr merge <n> --"
same "shipping.md defines one merge command" "$(grep -c 'gh pr merge <n>' "$shipdoc")" 1
same "shipping.md step 6 and Land both use it" "$(grep -cE '^(6\.|   - low risk and).*\(#merge-command\)' "$shipdoc")" 2
lacks "shipping.md merge block has no --auto" "$(cat "$docs/ship.tpl")" "--auto"
# shellcheck disable=SC2016 # literal Markdown code spans
has "shipping.md gives the squash revert line" "$ship_text" '`git revert <merged SHA>` without `-m 1` for `squash`'

# Claims about zhrn plan. The behaviour is tested in cli/tests/unit/plan: select.test.ts
# (R15, several active plans) and guard.test.ts (R6, which paths raise the lane).
# shellcheck disable=SC2016 # literal Markdown code spans
{
	retro_text=$(flat "$root/skills/stages/retro/references/retro.md")
	lacks "retro.md drops the one-active-plan claim" "$retro_text" "guard allows one"
	has "retro.md: several active plans need --plan" "$retro_text" 'Several plans may be active; when more than one is, `zhrn plan` needs `--plan <slug>`'
	check_text=$(flat "$root/skills/stages/check/references/check.md")
	lacks "check.md: an always-review path alone raises no lane" "$check_text" "touches an always-review path"
	has "check.md: High-risk paths raise the lane" "$check_text" 'an `AGENTS.md` `- High-risk paths:` glob raises the declared lane to `high-risk`'
	has "check.md: Always-review is only the fallback" "$check_text" 'Only an `AGENTS.md` that lists no high-risk path falls back to its `- Always-review paths:`'
	has "check.md: Review-exempt never raises" "$check_text" 'a `- Review-exempt paths:` match never raises the lane'
	has "check.md: the guard needs the same change" "$check_text" "a change here needs the same change in the guard"
}

# Claims about formal domains: a formal verify skill never stands in for the app's verify
# skill, and the skill that writes one keeps its limits. The policy file's parser and guard are
# tested in cli/tests/unit/plan and test-plan-guard.sh. These prove the text, not that an agent follows it.
# shellcheck disable=SC2016 # literal Markdown code spans
{
	exercise_text=$(flat "$root/skills/stages/check/references/check-exercise.md")
	has "check-exercise.md: the app verify skill has a Launch section" "$exercise_text" 'a `.claude/skills/verify-*/` with a Launch section'
	has "check-exercise.md: a formal verify skill does not count" "$exercise_text" "a formal verify skill has no Launch section and does not count"
	has "onboard rows.md: a formal verify skill does not count" "$(flat "$root/skills/tools/onboard/references/rows.md")" "with a Launch section exists; a formal verify skill does not count"
	for f in "$root"/.claude/skills/verify-*/SKILL.md; do
		name=$(basename "$(dirname "$f")")
		if [ -f "$(dirname "$f")/broken.json" ]; then
			has "$name says it is a formal verify skill" "$(flat "$f")" "A formal verify skill:"
			same "$name has no Launch section" "$(grep -c '^## Launch' "$f")" 0
		else
			same "$name has a Launch section" "$(grep -c '^## Launch' "$f")" 1
		fi
	done
	formal=$root/skills/tools/create-formal-verification-skill
	formal_text=$(flat "$formal/SKILL.md")
	has "create-formal: a broken variant for each check" "$formal_text" "**A broken variant for each check.**"
	has "create-formal: models only for state, order, retry or concurrency" "$formal_text" "**A model only for state, order, retry or concurrency.**"
	has "create-formal: a property test on the real code beside each model" "$formal_text" "Beside each model there is a property test on the real code"
	has "create-formal: TLA-ts is pinned" "$formal_text" '`tla@0.0.23`'
	has "create-formal: no write before the owner's OK" "$formal_text" "nothing is written in the repository before the owner's OK for that repository"
	has "create-formal: never commits on the default branch" "$formal_text" "never on the default branch"
	has "create-formal: reads the licence first" "$formal_text" "**Read the licence first.**"
	maintain_text=$(flat "$formal/references/maintain.md")
	for word in '`in sync`:' '`updated`:' '`bug: <promise>`:' '`blocked: <what is needed>`:'; do
		has "create-formal maintain: outcome $word" "$maintain_text" "$word"
	done
	has "create-formal maintain: never weakens a property" "$maintain_text" "Never weaken a property"
	same "create-formal: asks for no JVM" "$(grep -rlwiE 'java|tla2tools' "$formal" | wc -l | tr -d ' ')" 0
}

# A writer whose environment is broken has a reason of its own to report.
for f in skills/stages/work/references/operator-rules.md skills/stages/work/references/work-swarm.md agents/engineer.md agents/worker.md skills/poteto-mode/playbooks/autonomous-run.md; do
	if grep -qE 'BLOCKED \((spec \| premise \| scope \| )?environment\)' "$root/$f"; then ok "BLOCKED (environment) is a reason in $f"; else bad "BLOCKED (environment) is missing from $f"; fi
done

# What a run may fix beside its goal is the owner's decision: these three conditions and no others.
run_text=$(cat "$root/skills/poteto-mode/playbooks/autonomous-run.md")
has "autonomous-run: a problem beside the goal is fixed only under the three conditions" "$run_text" 'Fix a problem outside the Goal only when it blocks the Goal, the fix can be undone, and the fix sits in its own PR; log it as a `decision`'
has "autonomous-run: the job does not merge or ask for the deploy before its fix PR" "$run_text" "The job's PR can build on it, but asks for no deploy yes and does not merge before it"
has "autonomous-run: a fix PR merges on two checks" "$run_text" 'On a run `until: merged` or `live` the fix'\''s plan goes `until: merged`, and the coordinator merges the fix PR through step 6 with no word from the owner, on two checks: an independent full verdict and green CI at its head.'
has "autonomous-run: a fix PR does not deploy before the yes" "$run_text" "or when a merge to the base deploys by itself, because that would come before the deploy yes"
has "autonomous-run: a fix PR is judged on its own" "$run_text" "That PR gets its own plan and its own step 4, whose proof set needs neither the app verify nor a formal check, unless its lane"
has "autonomous-run: only these PRs are merged" "$run_text" "and only the job's own PR, PRs the owner named and a fix PR under *Stay in scope*."
has "autonomous-run: two checks are for a fix PR alone" "$run_text" 'For every other PR leave `fix` empty.'
has "autonomous-run: a merge that deploys is asked about first" "$run_text" "find out whether a merge to the base deploys by itself, and write the answer under the assumptions; not known → treat it as yes. Yes → a merge is a deploy, so the run goes \`until: live\`, or \`until: pr\` and the owner merges."
has "autonomous-run: a run that stops earlier merges no fix PR" "$run_text" 'On a run that stops earlier the fix'\''s plan goes `until: pr`, and the owner gets both PRs.'
has "autonomous-run: the deploy question waits for the fix PR" "$run_text" "With the verdict pushed and no fix PR still open, ask for deploy"

# Intake: the wording is there; that an agent follows it needs a live run.
sharpen_text=$(cat "$root/skills/reason/sharpen/SKILL.md")
has "sharpen asks one question with two options" "$sharpen_text" 'ask one question with two options and stop until it is answered: **build A**, or **research a deeper A first**'
has "sharpen gives no invented time" "$sharpen_text" '"no measured runs yet"'
has "sharpen still only rewrites" "$sharpen_text" "Authorization: rewrite only."
has "sharpen does not ask for the goal twice" "$sharpen_text" 'do not ask for the goal again'
has "sharpen skips the question for a bounded change" "$sharpen_text" 'when the task is one bounded change, which is A'
has "sharpen sends an unclear requirement to unclear.md" "$sharpen_text" '[references/unclear.md](references/unclear.md) first'
has "a yes to the rewrite does not start the playbook again" "$(cat "$root/skills/poteto-mode/playbooks/sharpen.md")" 'A yes to a rewrite that exists starts at step 4.'
has "think prototypes in the scratchpad only" "$(cat "$root/skills/reason/think/SKILL.md")" "a prototype inside the project needs the user's go-ahead"
has "unclear.md writes nothing into the project" "$(cat "$root/skills/reason/sharpen/references/unclear.md")" 'no prototype, model or package goes into the project'
has "sharpen: never build the deeper version unasked" "$sharpen_text" "never build the deeper version without the user's yes to the rewrite"
brainstorm_text=$(cat "$root/skills/stages/brainstorm/references/brainstorm.md")
has "brainstorm asks only when two readings differ" "$brainstorm_text" "Ask only when two readings of the request would give different results: every question in one round"
has "brainstorm writes its assumptions and goes on" "$brainstorm_text" 'write what you assumed under its `assumptions:`, and go on without a question'
lock_text=$(cat "$root/skills/stages/brainstorm/references/brainstorm-lock.md")
has "the lock fills a missing element instead of asking" "$lock_text" 'fill a missing element yourself and write it under `assumptions:`'
has "the lock takes build A as the yes" "$lock_text" '("build A" from `sharpen` counts)'
has "brainstorm sends an unclear requirement to unclear.md" "$brainstorm_text" 'references/unclear.md'
has "unclear.md asks one question per conflict, once" "$(cat "$root/skills/reason/sharpen/references/unclear.md")" "One question per conflict, all in one round"
same "unclear.md pins the version of the checker" "$(grep -cE 'npm install tla@[0-9]+[.][0-9]+[.][0-9]+`' "$root/skills/reason/sharpen/references/unclear.md")" 1

# pstack principles: each kept one is named once, in the step it decides.
while IFS='|' read -r file name; do
	same "principle '$name' in $file only" "$(cd "$root/skills" && grep -rnoF "**$name" --include='*.md' . | sed 's|^\./||; s|:.*||')" "$file"
done <<'EOF'
reason/hunt/SKILL.md|Attack the premise
reason/hunt/SKILL.md|Fix root causes
reason/think/references/lenses.md|Boundary discipline
stages/work/references/work-full.md|Build the lever
stages/work/references/work-full.md|Test behavior, not implementation
stages/work/references/work-bounded.md|Laziness protocol
stages/work/references/work-swarm.md|Guard the context window
stages/work/references/work-swarm.md|Never Block on the Human
stages/work/references/work-swarm.md|Separate before serializing shared state
stages/retro/references/encoding-invariants.md|Encode lessons in structure
stages/check/references/check-review.md|Make operations idempotent
stages/check/references/check.md|Prove it works
stages/to-plan/references/to-plan.md|Outcome-oriented execution
stages/to-plan/references/to-plan.md|Sequence verifiable units
poteto-mode/playbooks/prototype.md|Exhaust the design space
poteto-mode/playbooks/perf-issue.md|Explain the number
poteto-mode/playbooks/feature.md|Foundational thinking
poteto-mode/playbooks/feature.md|Redesign from first principles
poteto-mode/playbooks/refactoring.md|Model the domain
poteto-mode/playbooks/refactoring.md|Migrate callers, then delete the old API
poteto-mode/playbooks/refactoring.md|Minimize reader load
poteto-mode/playbooks/refactoring.md|Subtract before you add
EOF
notice=$(cat "$root/skills/poteto-mode/NOTICE.md")
has "NOTICE lists experience-first as left out" "$notice" '`experience-first` settles product taste'
has "NOTICE lists type-system-discipline as left out" "$notice" '`type-system-discipline` holds only for typed languages'
for f in to-plan/references/to-plan.md brainstorm/references/brainstorm-lock.md; do
	plan_text=$(cat "$root/skills/stages/$f")
	has "$f: what runs at once, with the files per owner" "$plan_text" '- at once: <tasks per wave, or none>; files: <owner → files>'
	has "$f: agent time" "$plan_text" '- agent time: <role> p50 <min> over <n> runs, or too few runs'
done

# agent-time.py: 6 worker runs of 1..6 min, one with a long wait; 4 engineers, one of them in a worktree; workers of other projects.
at_repo=$tmp/at-repo
at_home=$tmp/at-home
mkdir -p "$at_repo" && at_repo=$(cd "$at_repo" && pwd -P) && git -C "$at_repo" init -q
git -C "$at_repo" -c user.name=t -c user.email=t@example.com commit -q --allow-empty -m init
git -C "$at_repo" worktree add -q --detach "$at_repo-tree"
at_logs=$at_home/.claude/projects/$(printf '%s' "$at_repo" | sed 's/[^A-Za-z0-9]/-/g')
at_run() { # <folder> <id> <role> <minutes> [extra record]
	mkdir -p "$1/s/subagents"
	printf '{"agentType":"%s","description":"SECRET TASK"}' "$3" >"$1/s/subagents/agent-$2.meta.json"
	{
		printf '{"type":"user","timestamp":"2026-12-01T00:00:00Z","message":{"content":"SECRET TASK"}}\nnot json\n'
		printf '{"type":"assistant","timestamp":"2026-12-01T00:0%s:00Z","message":{"id":"m","usage":{"output_tokens":%s00}}}\n' "$4" "$4" "$4" "$4"
		[ -z "${5:-}" ] || printf '%s\n' "$5"
	} >"$1/s/subagents/agent-$2.jsonl"
}
for i in 1 2 3 4 5; do at_run "$at_logs" "w$i" worker "$i"; done
at_run "$at_logs" w6 worker 6 '{"type":"user","timestamp":"2026-12-01T09:00:00Z"}'
at_run "$at_logs" s1 scout 1
at_run "$at_logs" s2 scout 2
at_run "$at_logs-other" x1 worker 9
at_run "$at_logs" n1 worker 9 '{"type":"user","cwd":"/somewhere/else","timestamp":"2026-12-01T00:20:00Z"}'
for i in 1 2 3; do at_run "$at_logs" "e$i" engineer "$i"; done
at_run "$at_logs-tree" e4 engineer 4
at_run "$at_logs" r1 'a\nSECRET' 1
# Broken logs do not cost the report.
at_run "$at_logs" b1 scout 1 '{"type":"assistant","message":{"id":{"a":1},"usage":{"output_tokens":1}}}'
printf '[%.0s' $(seq 100000) >"$at_logs/s/subagents/agent-b2.jsonl"
mkdir "$at_logs/s/subagents/agent-b3.jsonl"
at() { (cd "$at_repo" && HOME=$at_home python3 -I "$root/skills/stages/retro/scripts/agent-time.py" "$@"); }
same "agent-time.py: percentiles per role, worktrees in, a wait capped, no task text, no other project, broken logs skipped" "$(at)" 'engineer: too few runs (4)
scout: too few runs (3)
unknown: too few runs (1)
worker: p50 3.0 min, p90 21.0 min, 300 output tokens p50, 6 runs'
same "agent-time.py --days drops older runs" "$(at --days 0.001)" 'no agent runs recorded for this project'

# The names dropped for pstack's: none left outside history, the code that retires them, NOTICE and the
# review lists of AGENTS.md, which keep skills/poteto/** until the owner approves removing it. `architect` is a
# skill again; only the agent of that name (now `challenger`) stays gone.
old_paths='skills/poteto([^-]|$)|poteto/(playbooks|references|scripts)|reason/ambition|tools/create-verify([^[:alnum:]-]|$)|agents/architect|(^|[^[:alnum:]-])(ship|perf|pause|ambition)[.]md'
old_names='(^|[^[:alnum:]-])([Pp]oteto|[Aa]mbition|create-verify|Create Verify)([^[:alnum:]-]|$)|(^|[^[:alnum:]-])architect[`"*]* (sub-?)?agents?([^[:alnum:]-]|$)|(^|[^[:alnum:]])(sub-?)?agents? [`"*]*architect([^[:alnum:]-]|$)|subagent_type["`]?[:=] ?["`]?architect'
old_playbooks='`(ship|perf|pause)`|\[(ship|perf|pause)\]\(|Playbook: (ship|perf|pause)$|ship stage|(ship|perf|pause)`? playbook'
left() { # <pattern> <pathspec>...: the hits; a grep that cannot run is a hit too
	local rc=0 pattern=$1
	shift
	git -C "$here" grep -nI -E "$pattern" -- "$@" || rc=$?
	[ "$rc" -le 1 ] || echo "git grep exited $rc"
}
history=(':!.monows/plans' ':!.monows/research' ':!CHANGELOG.md' ':!evals' ':!site' ':!cli/tests/fixtures' ':!scripts/ci/fixtures/upstream-ledger')
retiring=(':!skills/poteto-mode/NOTICE.md' ':!scripts/reinstall-all.sh' ':!scripts/install-agents.sh' ':!scripts/ci/test-reinstall-all.sh' ':!scripts/ci/test-skill-scripts.sh')
left=$(left "$old_paths|$old_names" . "${history[@]}" "${retiring[@]}" ':!skills/reason/sharpen/references/depth.md' ':!scripts/ci/test-plan-consumer.sh' 2>&1 |
	grep -vE '^AGENTS[.]md:[0-9]+:- (Always-review|High-risk) paths: ' || true)
left+=$(left "$old_playbooks" . "${history[@]}" "${retiring[@]}" ':!skills/tools/git/SKILL.md' 2>&1)
same "no old skill, playbook or agent name is left" "$left" ""

echo "$pass passed, $fail failed"
[ "$fail" -eq 0 ]
