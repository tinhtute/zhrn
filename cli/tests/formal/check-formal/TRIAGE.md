# Triage fragment: cli/src/check/formal.ts (formal-gate wave 2, T3)

## Triage

| file | fast-check | quint | tla-ts |
|------|------------|-------|--------|
| `cli/src/check/formal.ts` | fits: classify is a pure function of one finished run and the declared violation signal | none: the outcome is a pure function of one run; the timer/close/error race has a done guard and nothing a model adds | none: as quint; the real gap (timeout sends SIGTERM only) is liveness under a child that ignores TERM, shown by a direct repro below |

## Results

| file | tool | coverage | runtime | ci | bugs |
|------|------|----------|---------|----|------|
| `cli/src/check/formal.ts` | fast-check | real code, sampled 1000 runs: classify agrees with FORMAL_HELP's five-rule table, no violation without a declared signal, every outcome reached | 0.4s | yes | term-only-timeout |

term-only-timeout (hardening, not a contract break: PROOF_HELP documents SIGTERM): on a
timeout runChecker sends SIGTERM to the process group and nothing after it
(cli/src/check/formal.ts:141-144; the same in cli/src/check/proof.ts:364-366), so a
checker that ignores TERM outlives `-t`. Not a property: it needs a live process. From cli/:

    bun build src/cli.ts --outfile /tmp/zhrn-dev --target bun >/dev/null
    time /tmp/zhrn-dev check formal -t 1 -- sh -c 'trap "" TERM; sleep 6'   # returns after 6 s, rc 20; with `sleep infinity` it never returns
