# Triage fragment: cli/src/paths/index.ts (formal-gate wave 2, T3)

## Triage

| file | fast-check | tla-ts |
|------|------------|--------|
| `cli/src/paths/index.ts` | fits: oracle-free glob laws and pathLists against a reference line parser | none: glob matching is a string function and TLA+ strings are opaque sequences, nothing gained over generated input |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/paths/index.ts` | fast-check | real code, sampled 2000 runs over a 16-character glob alphabet: an escaped path matches itself and only itself (case-sensitive), `*` matches all, `dir/*` and `dir/**` iff the path starts with `dir/`, the libc-dependent constructs it names are refused, pathLists matches a reference parser | 0.3s | yes | none |

Not in CI, on purpose: a differential against bash `[[ p == $g ]]`. On this machine,
200 000 random pairs over the full glob alphabet (brackets, classes, extglob, escapes)
gave 0 differences against bash 5.3.9. Extended globs are refused since (`glob-refusal`); `cli/tests/replay/paths-glob.ts` compares every other glob with the matcher before that change and needs the full git history. The port targets bash 5.3, and runners ship other
versions, so a CI run would compare against the wrong oracle.
