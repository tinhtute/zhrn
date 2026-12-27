# check risk

## Sub-features
- `zhrn check risk <base> <head>`: prints the mechanical risk facts of `<base>...<head>` as JSON: counted and excluded lines, `always_review_hits`, `hits`, test changes, CI and manifest touches. Paths come from the repository's `AGENTS.md` § Unattended Shipping.

## How to get to it (user POV)
The check stage's risk step (`check-risk.md`) runs it on the PR range, then judges low or high risk from the facts.

## Driving it with zhrn
```bash
zhrn check risk "$(git rev-list --max-parents=0 HEAD)" HEAD   # rc 0
#   "always_review_hits": ["AGENTS.md"]   and   "ci_config_touched": true (install writes a workflow)
zhrn check risk 0000000000000000000000000000000000000000 HEAD  # rc 2; stderr "zhrn check risk: unknown commit: 0000…"
```

## Gotchas
- Outside a git repository it exits 2 with `not a git repository`.
- The sandbox's `AGENTS.md` is the installed template, so the always-review list differs from this repository's. Assert on facts the sandbox diff produces, not on this repository's paths.
- Full-history replay against real goldens is `(cd cli && bun tests/replay/risk-history.ts)`, not this skill.
