#!/usr/bin/env bash
# Recipe: REPO=<empty dir> bash bunskip.sh  -> a repo with branch change checked out
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_lib.sh"
new_repo
printf 'test.%s("a")\ntest.skipIf(true)("b", () => {})\ntest.if(false)("c", () => {})\ntest.failing("d", () => {})\nit.skipIf(x)("e", () => {})\ndescribe.%s("g")\ndescribe.skipIf(y)("h", () => {})\nit.%s("i")\ntest.todoIf(z)("j")\nit.failingIf(w)("k", () => {})\nlatest.%s()\n' todo todo todo todo >"$REPO/src/b.js"
commit
