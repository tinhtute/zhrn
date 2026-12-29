#!/bin/sh
# Fake model checker for `zstack-cli check formal` tests; run as `sh checker.sh <mode>`.
# `violation` and `parse` exit with the same code and differ only in their output,
# as `bun test` does for a failing property and a test file that does not parse.
case "$1" in
  pass) echo "checked 42 states, no error"; exit 0 ;;
  violation) echo "Error: invariant Safe is violated"; echo "counterexample: s0 -> s1" >&2; exit 1 ;;
  parse) echo "error: unexpected token at spec.tla:3:7" >&2; exit 1 ;;
  violation12) echo "Error: invariant Safe is violated"; exit 12 ;;
  missing) exit 127 ;;
  slow) echo "exploring"; sleep 30; echo "done"; exit 0 ;;
  *) echo "unknown mode: $1" >&2; exit 64 ;;
esac
