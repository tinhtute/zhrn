#!/usr/bin/env bash
# A formal domain of .monows/proof-policy.json holds: its checks pass on the real code, its
# pass check fails on a broken copy, and its three records agree.
#
# Usage: bash scripts/ci/test-formal-domain.sh --clean|--broken|--record <domain>
#   --clean   run every check command of the domain's policy entry; each must exit 0
#   --broken  copy the working tree to a scratch directory, require the --expect pass checks to
#             pass there, apply .claude/skills/verify-<domain>/broken.json
#             ({"file","from","to","shows"}; from occurs once), and require one of them to
#             fail with "shows" in its output, so a crash is not taken for a violation.
#             The working tree is never written.
#   --record  the policy entry, .claude/skills/verify-<domain>/SKILL.md (its "text globs" and
#             "bash checks" blocks) and .claude/rules/<domain>.md (its paths: list and its
#             "bash checks" block) name the same globs and the same commands, in order; and
#             each model under the globs that restates a file by hand (a line
#             "// Restates by hand: <path>", or \* in a .tla file) has a check that names that path with --source and --synced
# A new domain adds no code here: a policy entry, a verify skill with broken.json, a rule file.
# Needs bun and the cli/ devDependencies (bun install in cli/).
# Exit: 0 holds; 1 does not; 2 usage; 3 cannot run.
set -euo pipefail
export LC_ALL=C

ROOT=$(cd "$(dirname "$0")/../.." && pwd)
# Inside a Git hook the caller's GIT_DIR/GIT_INDEX_FILE would steer git in the scratch copy.
# shellcheck disable=SC2046
unset $(git -C "$ROOT" rev-parse --local-env-vars)

usage() { echo "usage: test-formal-domain.sh --clean|--broken|--record <domain>" >&2; exit 2; }
fail() { echo "FAIL: $*"; exit 1; }
cannot() { echo "error: $*" >&2; exit 3; }
case "${1:-}" in
  -h | --help) sed -n '2,20p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
  --clean | --broken | --record) MODE=${1#--} ;;
  *) usage ;;
esac
[ $# -eq 2 ] || usage
DOMAIN=$2
command -v bun >/dev/null || cannot "bun is not on PATH"
SKILL=.claude/skills/verify-$DOMAIN
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

# The policy as the plan guard parses it: an entry the guard would refuse fails here too.
cat > "$WORK/domain.ts" <<'EOF'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
const [root = '', mode = '', name = '', skill = ''] = process.argv.slice(2)
const { parseFormalArgs, parseProofPolicy, POLICY_FILE, simpleCommands } = await import(join(root, 'cli/src/plan/policy.ts'))
const die = (why: string): never => { console.log('FAIL: ' + why); process.exit(1) }
const read = (rel: string): string => {
  try { return readFileSync(join(root, rel), 'utf8') } catch { return die('cannot read ' + rel) }
}
const domains = parseProofPolicy(read(POLICY_FILE))
if (typeof domains === 'string') die(POLICY_FILE + ': ' + domains)
const domain = domains.find((d: { name: string }) => d.name === name)
if (domain === undefined) die(POLICY_FILE + ' has no domain ' + name)
if (mode === 'checks') { console.log(domain.checks.join('\n')); process.exit(0) }

const block = (text: string, info: string, rel: string): string[] => {
  const found = [...text.matchAll(/^```(.*)\n([\s\S]*?)^```$/gm)].filter((m) => m[1] === info)
  if (found.length !== 1) die(rel + ' has ' + found.length + ' "' + info + '" blocks, needs 1')
  return found[0]![2]!.split('\n').filter((l) => l !== '')
}
const skillFile = join(skill, 'SKILL.md')
const ruleFile = '.claude/rules/' + name + '.md'
const rule = read(ruleFile)
const front = /^---\n([\s\S]*?)\n---\n/.exec(rule)?.[1] ?? die(ruleFile + ' has no frontmatter')
const paths = (/^paths:\n((?: +- .*(?:\n|$))+)/m.exec(front)?.[1] ?? die(ruleFile + ' has no paths: list'))
  .trimEnd().split('\n').map((l) => l.replace(/^ +- /, '').replace(/^"(.*)"$/, '$1'))
const places: [string, string, string[], string[]][] = [
  [skillFile, 'globs', block(read(skillFile), 'text globs', skillFile), domain.globs],
  [skillFile, 'checks', block(read(skillFile), 'bash checks', skillFile), domain.checks],
  [ruleFile, 'globs', paths, domain.globs],
  [ruleFile, 'checks', block(rule, 'bash checks', ruleFile), domain.checks],
]
let bad = 0
for (const [rel, what, got, want] of places) {
  if (JSON.stringify(got) === JSON.stringify(want)) { console.log('ok ' + rel + ': ' + want.length + ' ' + what); continue }
  bad = 1
  console.log('FAIL: ' + rel + ' and ' + POLICY_FILE + ' name different ' + what)
  for (const g of got.filter((x) => !want.includes(x))) console.log('  only in ' + rel + ': ' + g)
  for (const w of want.filter((x: string) => !got.includes(x))) console.log('  only in ' + POLICY_FILE + ': ' + w)
}
const listed = Bun.spawnSync(['git', 'ls-files', '-co', '--exclude-standard', '--', ...domain.globs.map((g: string) => ':(glob)' + g)], { cwd: root })
const files = listed.stdout.toString().split('\n').filter((f) => /\.(tla|tlats|tla\.ts)$/.test(f))
const synced = domain.checks.flatMap((c: string) => simpleCommands(c) ?? [])
  .flatMap((words: string[]) => parseFormalArgs(words.slice(words.indexOf('formal') + 1))?.sources ?? [])
for (const file of files) {
  for (const [, source] of read(file).matchAll(/^(?:\/\/|\\\*)\s*Restates by hand: (\S+)$/gm)) {
    if (synced.includes(source)) { console.log('ok ' + file + ': a check holds ' + source + ' with a synced digest'); continue }
    bad = 1
    console.log('FAIL: ' + file + ' restates ' + source + ' by hand, and no check of ' + name + ' has --source ' + source + ' --synced <sha256>')
  }
}
process.exit(bad)
EOF

if [ "$MODE" = record ]; then
  bun "$WORK/domain.ts" "$ROOT" record "$DOMAIN" "$SKILL"
  exit $?
fi

bun "$WORK/domain.ts" "$ROOT" checks "$DOMAIN" "$SKILL" > "$WORK/checks" || { cat "$WORK/checks"; exit 1; }

# run_in DIR COMMAND: the command's exit code in RC, its output in $WORK/out.
run_in() {
  RC=0
  (cd "$1" && bash -c "$2") > "$WORK/out" 2>&1 < /dev/null || RC=$?
}
show() { tail -n 15 "$WORK/out" | sed 's/^/    /'; }

if [ "$MODE" = clean ]; then
  while IFS= read -r check <&3; do
    SECONDS=0
    run_in "$ROOT" "$check"
    show
    [ $RC = 0 ] || fail "exit $RC: $check"
    echo "ok ${SECONDS}s: $check"
  done 3< "$WORK/checks"
  exit 0
fi

BROKEN=$SKILL/broken.json
[ -f "$ROOT/$BROKEN" ] || fail "no $BROKEN"
SCRATCH=$WORK/tree
mkdir "$SCRATCH"
(cd "$ROOT" && git ls-files -co --exclude-standard -z | while IFS= read -r -d '' f; do
  if [ -e "$f" ] || [ -L "$f" ]; then printf '%s\0' "$f"; fi
done > "$WORK/files" && tar -cf - --null -T "$WORK/files") | tar -xf - -C "$SCRATCH"
(cd "$ROOT" && git ls-files '*package.json') | while IFS= read -r p; do
  d=$(dirname "$p")
  if [ -d "$ROOT/$d/node_modules" ]; then ln -sfn "$ROOT/$d/node_modules" "$SCRATCH/$d/node_modules"; fi
done
grep -e '--expect pass ' "$WORK/checks" > "$WORK/pass" || fail "domain $DOMAIN has no --expect pass check"

while IFS= read -r check <&3; do
  run_in "$SCRATCH" "$check"
  [ $RC = 0 ] || { show; fail "exit $RC in the scratch copy before the mutation: $check"; }
  echo "ok unmutated copy passes: $check"
done 3< "$WORK/pass"

cat > "$WORK/mutate.ts" <<'EOF'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const [tree = '', spec = ''] = process.argv.slice(2)
const { file, from, to } = JSON.parse(readFileSync(join(tree, spec), 'utf8'))
const text = readFileSync(join(tree, file), 'utf8')
const hits = text.split(from).length - 1
if (hits !== 1) { console.log('FAIL: ' + spec + ': "from" occurs ' + hits + ' times in ' + file + ', needs 1'); process.exit(1) }
const next = text.replace(from, () => to)
if (next === text) { console.log('FAIL: ' + spec + ' does not change ' + file); process.exit(1) }
writeFileSync(join(tree, file), next)
console.log('ok mutated ' + file + ' in the scratch copy')
EOF
SHOWS=$(bun -e 'console.log(JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8")).shows ?? "")' "$SCRATCH/$BROKEN")
[ -n "$SHOWS" ] || fail "$BROKEN names no \"shows\" text"
bun "$WORK/mutate.ts" "$SCRATCH" "$BROKEN"

while IFS= read -r check <&3; do
  run_in "$SCRATCH" "$check"
  if [ $RC != 0 ]; then
    show
    grep -qF -- "$SHOWS" "$WORK/out" || fail "the mutated copy fails without \"$SHOWS\": $check"
    echo "ok mutated copy fails, exit $RC: $check"
    exit 0
  fi
done 3< "$WORK/pass"
fail "every --expect pass check of $DOMAIN still passes on the broken copy"
