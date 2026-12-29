# check worktree

## Sub-features
- `zstack-cli check worktree <sha>`: creates `$TMPDIR/verify-ro.XXXXXX/{tree,target,tmp}`, checks `<sha>` out detached in `tree`, makes it read-only and prints the tree path.
- `zstack-cli check worktree --remove <path>`: restores write access, removes the linked worktree and its `verify-ro.*` dir. It refuses any path that does not fit that layout.

## How to get to it (user POV)
The `verifier` agent gets a read-only tree at the commit under review, so a proof cannot edit the tree it is checking.

## Driving it with zstack-cli
```bash
P=$(TMPDIR=$work/tmp zstack-cli check worktree "$(git rev-parse HEAD)")   # rc 0; prints …/verify-ro.XXXXXX/tree
touch "$P/probe"                         # rc 1; "Permission denied"
git -C "$P" rev-parse HEAD               # the sha passed in
zstack-cli check worktree --remove "$P"        # rc 0; the verify-ro.* dir is gone; `git worktree list` no longer shows it
zstack-cli check worktree --remove "$PWD"      # rc 2; "not a zstack-cli check worktree path: …"
```

## Gotchas
- Point `TMPDIR` into the run's own work dir, so a crashed run leaves no `verify-ro.*` in the shared temp dir.
- `agents/verifier.md` sets `TMPDIR` to a sibling of the tree inside `verify-ro.*`, and `--remove` deletes that whole directory, evidence included. Run `e2e.sh` with `VERIFY_ZHRN_EVIDENCE_BASE` outside the `verify-ro.*` directory, or copy the evidence out before `--remove`.
- `rm -rf` cannot delete the tree while it is read-only. Always `--remove` it, or `chmod -R u+w` first.
- Root can still write in the tree. The enforcement is filesystem permissions only.
