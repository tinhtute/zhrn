#!/usr/bin/env bash
# models.json is the role -> model policy for the harness agents; each agents/*.md
# must carry the model its tier names, and every agent file must have a policy row.
set -euo pipefail
# Run from inside a Git hook, the caller's GIT_* would steer fixture repos.
# shellcheck disable=SC2046
unset $(git rev-parse --local-env-vars)
root="$(cd "$(dirname "$0")/../.." && pwd)"
policy="$root/models.json"
fail=0
listed=$(jq -r '.agents[].agent' "$policy" | sort)
present=$(cd "$root/agents" && ls *.md | sed 's/\.md$//' | sort)
if [ "$listed" != "$present" ]; then
  echo "agent files and models.json rows differ:"; diff <(echo "$listed") <(echo "$present") || true; fail=1
fi
for a in $listed; do
  want=$(jq -r --arg a "$a" '.tiers[(.agents[]|select(.agent==$a).tier)]' "$policy")
  jq -e --arg m "$want" '.available|index($m)' "$policy" >/dev/null || { echo "$a: tier model '$want' not in available"; fail=1; }
  f="$root/agents/$a.md"
  [ -f "$f" ] || continue
  got=$(awk '/^---$/{n++;next} n==1 && /^model:/{print $2}' "$f")
  name=$(awk '/^---$/{n++;next} n==1 && /^name:/{print $2}' "$f")
  [ "$got" = "$want" ] || { echo "$a: model '$got', policy wants '$want'"; fail=1; }
  want_e=$(jq -r --arg a "$a" '.agents[]|select(.agent==$a).effort // empty' "$policy")
  got_e=$(awk '/^---$/{n++;next} n==1 && /^effort:/{print $2}' "$f")
  [ -n "$want_e" ] || { echo "$a: models.json row has no effort"; fail=1; }
  [ "$got_e" = "$want_e" ] || { echo "$a: effort '$got_e', policy wants '$want_e'"; fail=1; }
  [ "$name" = "$a" ] || { echo "$a: frontmatter name '$name'"; fail=1; }
  adv=$(jq -r --arg a "$a" '.agents[]|select(.agent==$a).advisor // empty' "$policy")
  [ -z "$adv" ] || jq -e --arg m "$adv" '.available|index($m)' "$policy" >/dev/null || { echo "$a: advisor '$adv' not in available"; fail=1; }
  [ -z "$adv" ] || grep -q "\`$adv\` advisor" "$f" || { echo "$a: policy advisor '$adv' not named in the agent body"; fail=1; }
  grep -q '^maxTurns: [0-9]' "$f" || { echo "$a: missing maxTurns"; fail=1; }
  tools=$(awk '/^---$/{n++;next} n==1 && /^tools:/{sub(/^tools:[[:space:]]*/,"");print}' "$f")
  desc=$(awk '/^---$/{n++;next} n==1 && /^description:/{print}' "$f")
  edits=0
  case ", $tools," in *", Edit,"*|*", MultiEdit,"*|*", Write,"*|*", NotebookEdit,"*) edits=1 ;; esac
  if jq -e --arg a "$a" '.readOnly|index($a)' "$policy" >/dev/null; then
    [ -n "$tools" ] || { echo "$a: read-only agent has no tools allowlist"; fail=1; }
    [ "$edits" -eq 0 ] || { echo "$a: read-only agent allows an edit tool: $tools"; fail=1; }
  else
    # readOnly membership is pinned both ways: an agent that says it is
    # read-only, or whose allowlist has no edit tool, must be listed.
    if printf '%s' "$desc" | grep -qi 'read-only'; then echo "$a: description says read-only, but models.json readOnly omits it"; fail=1; fi
    if [ -n "$tools" ] && [ "$edits" -eq 0 ]; then echo "$a: tools allow no edit, but models.json readOnly omits it: $tools"; fail=1; fi
  fi
done
# The verifier judges in a read-only worktree and removes it afterwards; the
# behaviour is tested by `bun test` (cli/tests/unit/check/worktree.test.ts), so
# this job (no bun) pins only that the agent names the removal step.
grep -q 'zhrn check worktree --remove' "$root/agents/verifier.md" || { echo "verifier.md does not name the worktree removal step"; fail=1; }
for a in $(jq -r '.readOnly[]' "$policy"); do
  grep -qxF -- "$a" <<<"$listed" || { echo "models.json readOnly names '$a', which has no agents row"; fail=1; }
done
# grill and brainstorm dispatch the architect for an adr-candidate trade-off;
# the sentence is prose, so pin it.
for s in grill brainstorm; do
  # shellcheck disable=SC2016 # the backticks are literal Markdown
  grep -qF 'dispatch the read-only `architect` agent' "$root/skills/stages/$s/references/$s.md" ||
    { echo "skills/stages/$s/references/$s.md no longer dispatches the read-only architect agent"; fail=1; }
done
# judges: the model families a judge_model may name (check-risk.md § Judge: the model the judge ran on).
jq -e '.judges | length > 0' "$policy" >/dev/null || { echo "models.json: judges is empty"; fail=1; }
for m in $(jq -r '.judges[]?' "$policy"); do
  jq -e --arg m "$m" '.available|index($m)' "$policy" >/dev/null || { echo "judge model '$m' not in available"; fail=1; }
done
# judgeProfiles: logical exact ids a Validation judge_profile: may name; never a judge_model (check-validation.md).
if jq -e 'has("judgeProfiles")' "$policy" >/dev/null; then
  jq -e '.judgeProfiles | type == "object"' "$policy" >/dev/null || { echo "models.json: judgeProfiles is not an object"; fail=1; }
  for j in $(jq -r '.judgeProfiles | keys[]?' "$policy"); do
    printf '%s' "$j" | grep -qE '^[A-Za-z0-9][A-Za-z0-9._-]*$' || { echo "judge profile '$j' has an invalid id"; fail=1; }
    jq -e --arg j "$j" '(.judges // []) | index($j) | not' "$policy" >/dev/null || { echo "judge profile '$j' repeats a judges family name"; fail=1; }
    jq -e --arg j "$j" '.judgeProfiles[$j] | type == "object" and (.tier | type == "string" and length > 0)' "$policy" >/dev/null ||
      { echo "judge profile '$j' needs a nonempty tier string"; fail=1; }
    tier=$(jq -r --arg j "$j" '.judgeProfiles[$j].tier // empty' "$policy")
    [ -z "$tier" ] || jq -e --arg t "$tier" '.tiers | has($t)' "$policy" >/dev/null || { echo "judge profile '$j' names unknown tier '$tier'"; fail=1; }
  done
fi
[ "$fail" -eq 0 ] && echo "agent models OK ($(echo "$listed" | wc -l | tr -d ' ') agents)"
exit "$fail"
