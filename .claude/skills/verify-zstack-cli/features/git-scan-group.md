# git scan / group

## Sub-features
- `zstack-cli git scan`: scans the staged files for secrets and risky filenames and prints `secret: <file>:<line>`, never the value. It exits 0 clean, 1 on a hit, 3 if the scan could not run.
- `zstack-cli git group`: groups the staged files into commit kinds (`deps`, `config`, `test`, `docs`, `code`), one `<kind>: <path>` line each.

## How to get to it (user POV)
The git skill's commit flow scans before committing and splits a mixed staging area into one commit per group.

## Driving it with zstack-cli
```bash
git add src/a.ts package.json docs.md
zstack-cli git group     # rc 0; "code: src/a.ts" / "deps: package.json" / "docs: docs.md"
zstack-cli git scan      # rc 0; "ok"
git add src/creds.ts   # holds an AWS-style access key id, built at run time
zstack-cli git scan      # rc 1; "secret: src/creds.ts:1"; the key value appears in neither stdout nor stderr
```

## Gotchas
- Only staged content counts. An unstaged file is invisible to both commands.
- Never commit a literal test key, here or in `e2e.sh`: it trips this repository's scanners. Build it from fragments at run time.
- Outside a git repository both exit 2.
