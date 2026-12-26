#!/usr/bin/env bash
# measure-tests.sh - which test catches which break of cli/src, and proof that a deleted test was a repeat.
#
# Usage:
#   bash scripts/ci/measure-tests.sh --covered     every break a deleted test caught is still caught, by the test
#                                                  that cli/tests/replay/test-cleanup.tsv names for it. Only the
#                                                  listed breaks and names are checked: not that the list is whole,
#                                                  nor, for test-guards.sh, that a label built in a loop is gone
#   bash scripts/ci/measure-tests.sh --self-test   the measurement on a small tree with known answers
#   bash scripts/ci/measure-tests.sh --out FILE [--module REGEX] [--every N]
#                                                  plant one break at a time, or every Nth, in the files that match;
#                                                  FILE gets one JSON row per break with the tests that failed
#
# Works in scratch copies, one per core or MEASURE_JOBS; nothing in this checkout changes. A full measurement plants
# about 5,500 breaks and takes hours, so narrow it. Run it as a user other than root: tests of read-only files need that.
# Exit codes: 0 pass, 1 a check failed, 2 usage error.

set -euo pipefail
cd "$(dirname "$0")/../../cli"
# Run from inside a Git hook, the caller's GIT_* would steer the scratch copies.
# shellcheck disable=SC2046
unset $(git rev-parse --local-env-vars)
exec bun tests/replay/measure-tests.ts "$@"
