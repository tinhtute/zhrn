# Architect challenge: a default models.json for consumers

Read-only `architect` report (model `opus`), 2026-12-20, before the `formal-gate` plan lock. The lead checked `uninstall.ts:170-212`, `guard.ts:270-292`, `guard.ts:822-850` and `agents/verifier.md:4` against the source; the rest is the report's own reading.

## Problem
The decision is how a consumer repo gets a judge allowlist, so that R8 can pass on high-risk or mode-full gate lines. The leading option: `zhrn install` writes a root `models.json`, with judges taken from the detected host.

**F1 trace.** It holds in code, but only under preconditions the brief leaves out. It has not been reproduced.
- Every high-risk plan reaches R8 at close. The last line of each phase must be mode full with an independent judge (`cli/src/plan/guard.ts:307-308`).
- A gate line goes through `judgeRefusal` (guard.ts:482). Before the "no judges" text is reached:
  - a same-session judge exits at R3 (guard.ts:268-272)
  - a missing judge label exits at the R8 "needs judge independent" check (guard.ts:278)
  - when no default branch resolves (guard.ts:788-801), the staged path sets `range = noFork` (guard.ts:981, 1012). R8 then prints "no default branch resolves" with the push fix (guard.ts:280).
- When a default branch does resolve:
  - pre-commit runs `zhrn plan guard --staged` (consumer.ts:124)
  - `models.json` is read at merge-base(default, HEAD) (guard.ts:1025)
  - `readBlob` returns null for a missing file (guard.ts:761-767)
  - `judgePolicyOf(null)` returns judges `[]` (guard.ts:831-832)
  - the refusal is `R8: models.json at <sha12> lists no judges (failed closed)` with next action `git fetch origin` (guard.ts:281-283). Fetching cannot add the file.
- Pre-push `--range` (consumer.ts:188) gets the same result through guard.ts:988 and 993.
- Lanes rise easily. `RISKY_GLOBS` includes `AGENTS.md`, `*package.json` and `*schema*` (guard.ts:122-125), and install itself writes `AGENTS.md` (install.ts:157-173).

**Constraints the brief omits:**
1. **The judge's model comes from zhrn, not the consumer's host.** It is set by the globally installed harness agent: `agents/verifier.md:4` has `model: opus`, generated from this repo's `models.json:19-21` (AGENTS.md:11).
2. **Detection reads the installer's environment.** It looks at whoever runs install (detect.ts:41-46; claude-code is detected by `CLAUDECODE`, runtimes.json:75-82). The file it writes is committed and shared by the whole team.
3. **Nothing in a consumer protects the allowlist.**
   - `models.json` is not in `RISKY_GLOBS` (guard.ts:122-125).
   - The embedded `AGENTS.md` block has no path lists (`cli/docs/embedded/AGENTS.md:1-11`).
   - The SELF-GRANT check watches only `AGENTS.md` (guard.ts:931-933, 974).
   - Even in this repo, the High-risk list (AGENTS.md:105) omits `models.json`, and `reviewGlobs` prefers High-risk over Always-review (guard.ts:137-143). So a `models.json` edit raises the lane nowhere.

**What update and uninstall do today with a consumer-editable managed file.** `PROJECT.md` is the pattern the hypothesis follows.
- Install writes it only when absent (install.ts:145-155).
- Update recreates it whenever it is absent (update.ts:136-140), so a consumer who deletes it gets it back on every update.
- Update never refreshes its content, so a default allowlist would go stale when zhrn's judges change (inferred).
- Uninstall compares it with the recorded base hash (uninstall.ts:173-211):
  - unchanged and created by install: removed (195-198)
  - edited: `KEPT ... locally modified` (209)
  - no recorded base: `KEPT`, provenance unknown (185-186)

**What that means for `models.json`:**
- Every consumer on a host other than claude-code has to edit the file, so uninstall always keeps it and `git status --porcelain` is not empty afterwards.
- A committed, unchanged copy is removed, which shows up as a tracked deletion. The AGENTS.md Exercise only checks a fresh, uncommitted repo (inferred).
- The uninstall loop and the install origin/capture lists are hard-coded to the current four targets (uninstall.ts:173; install.ts:89, 99), so all three need extending.

**A consumer that already has a root `models.json`.** "Created only when absent" keeps their file, which is correct. But `judgePolicyOf` reads it anyway (guard.ts:833-835):
- With no `judges` key, a top-level array, or JSONC, the result is `[]`. F1 continues, and the only fix is editing their own unrelated file. That breaks the non-goal at `.monows/PROJECT.md:16`.
- If a `judges` string array means something else, it silently becomes the R8 allowlist (inferred).

## Alternatives
**A. Install writes a root `models.json` from the detected host (leading).**
- Cost:
  - three installer lists plus update and uninstall branches change (install.ts:89, 99, 145; update.ts:136; uninstall.ts:173)
  - a host-to-judges table is added
  - install output depends on the environment, so tests must pin the host env vars
- Rules out:
  - a clean uninstall for any consumer who edited the file
  - a fix for a human running install from a plain terminal: no host is detected, so it fails closed
  - Claude Code under T3: t3 is listed before claude-code and matches `CLAUDE_CODE_ENTRYPOINT=t3-code` (runtimes.json:49-58; detect.ts:42-44), so it fails closed with the same models (inferred)
  - a fix in the same PR as the install: the file only counts once it is on the default branch (guard.ts:988, 1025)

**B. Built-in fallback in the guard.** When `models.json` is absent at the base, use judges embedded at build time from zhrn's own `models.json`, the way `runtimes.json` is embedded (profile.ts:1, 65).
- Cost:
  - about 3 lines at guard.ts:831-832, 988 or 1025
  - the trust root moves into the binary version, so a consumer cannot pin judges per commit
- Rules out: per-repo judge choice, unless a `models.json` override exists.
- What it avoids: no consumer file is written, so the managed set, uninstall and the filename collision are untouched, and there is no wait for the base commit.

**C. A zhrn-owned source under `.monows/` (for example `judges.json`), or a `- Judges:` line read like the path lists (pathLists; guard.ts:986).**
- Cost: the guard reads a new path or line, and three docs change (check-validation.md:24, check.md:30, check-risk.md:27).
- Rules out the root-name collision. As an `AGENTS.md` line it gets lane raising from `RISKY_GLOBS` (guard.ts:122) and can join SELF-GRANT (guard.ts:913-933). That is the protection `models.json` lacks.
- If written into a consumer, it keeps the base-commit delay and the uninstall-of-an-edited-file problem.

**D. No default; only fix the next action.** guard.ts:282 prints the exact edit (`{"judges":["opus"]}`, then merge it to the default branch).
- Cost: 1 line plus a test (guard.test.ts:351).
- Rules out closing a high-risk plan out of the box: F1 stays a one-time manual step.
- Fully consistent with PROJECT.md:16 and the research note's fail-safe framing (`.monows/research/zhrn-verification/README.md:61, 76`).

**E. B + D.** The built-in fallback, plus a corrected next action when an existing `models.json` lists no judges. It covers the collision case without writing anything.

## Strongest counterargument
The host is the wrong key, and root `models.json` is the wrong place.

The judge's model comes from the verifier agent that the stage dispatches (check.md:30). That model is pinned in zhrn's own tree (`agents/verifier.md:4` from `models.json:19-21`), not by whichever host ran install (detect.ts:41-46). Under the leading option:
- a teammate who installs from a plain shell, T3 or Codex leaves the repo stuck in F1 (runtimes.json:49-58)
- a teammate who installs under Claude Code commits a list that then applies to everyone
- the list goes stale, because update never rewrites it (update.ts:136-140)

The written file is also a new trust root that no guard watches:
- it is not in `RISKY_GLOBS` (guard.ts:122-125)
- it is not in SELF-GRANT (guard.ts:931-933)
- reading at the base only stops a PR from granting itself. A direct commit to the default branch that touches no plan gets no plan checks at all (guard.ts:975-977).

So option A buys a label check of the same strength as a built-in fallback; the label is "declared, not proven" (AGENTS.md:13). In exchange it:
- adds a consumer file
- breaks a clean uninstall for every edited copy (uninstall.ts:209)
- takes a generic root filename a consumer may already use (guard.ts:833-835)
- strains PROJECT.md:16

B or E gets the same R8 result with no consumer write and no base-commit delay.

## Reversal conditions
- Consumers must pin or vary judges per repo or per commit, for example a team that runs non-Anthropic judges. Then B alone is not enough, and A or C is right.
- `CLAUDECODE` or `ZHRN_HOST` is shown to be set wherever humans actually run install. That weakens the detection objection.
- A consumer repro or a `test-plan-consumer.sh` case shows F1 does not fire, so no fix is needed. The script has 0 `models.json` or high-risk hits today.
- `models.json` gets lane-raising and SELF-GRANT coverage. That removes the unprotected-trust-root objection to A and C.
- Uninstall gains an explicit contract that a consumer-edited file is kept, with the Exercise scoped to fresh repos. That makes A's uninstall cost acceptable.
- zhrn's judges list changes often. That favours B over a copy that is never refreshed.

## Evidence gaps
- **F1 is not reproduced.** The only test (`cli/tests/unit/plan/guard.test.ts:351`) injects an empty `judgeRange` stub, so it never runs `readBlob` or `judgePolicyOf` against a missing file. No consumer fixture covers the path. Another rule at guard.ts:482, or the proof re-run, could stop a real run first.
- **Detection when install runs from inside Claude Code.** Not verified: whether `CLAUDECODE` is present when install runs through a Bash tool inside Claude Code, and absent in a plain terminal. A's coverage depends on it.
- **Other readers of `models.json`.** Only `cli/src` was searched for other readers that a judges-only consumer `models.json` might confuse. `scripts/install-agents.sh` showed no reference.
- **What the owner meant.** It is unclear whether "only claude-code has repository authority" means "judges come from zhrn's `models.json`". If it does, B satisfies the decision without a host table. Only the owner can confirm this.
- **The corrected next action is undefined.** The research note (README.md:93-109) does not say what R8 should print for the `noFork` case or the collision case.
