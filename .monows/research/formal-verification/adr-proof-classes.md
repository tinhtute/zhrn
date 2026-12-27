# Architect challenge: proof-class grammar and the path policy file

Read-only `architect` report (model `opus`), 2026-12-20, before the `formal-gate` plan lock. The lead checked `block.ts:124-136`, `guard.ts:120-126`, `guard.ts:486-496` and `guard.ts:972-979` against the source; the rest is the report's own reading.

> **Superseded in part, 2026-12-26 (plan `checks-in-step`).** Constraint 1 below no longer holds: the policy binds a path change too. `zhrn plan guard --range` runs the checks of every domain the range touches, with or without a plan, and a plan's proof set needs the domain's class but not its commands. The text below stays as it was written.

## Problem

The decision is to widen the closed `p:` class vocabulary (`cli/src/plan/types.ts:28`, checked as an ordered subsequence at `cli/src/plan/block.ts:129-134`) with `property`, `model` and `proof` (`.monows/research/formal-verification/README.md:91,119`). A new JSON file would map changed-path globs to required classes. The guard reads that file at the base commit.

Five constraints the brief leaves out:

1. **The policy binds a gate, not a path change.**
   - The guard returns early when the diff touches no plan (`cli/src/plan/guard.ts:975-978`).
   - It builds the lane/path gate only when a plan adds a new judged `v` line (`guard.ts:1111-1112`).
   - R4 runs only for each new approvable `v` line (`guard.ts:487-494`).
   - So a planless "bounded change" (`AGENTS.md`, Harness) to a covered path is never checked.
   - Changed paths are counted over the whole range or fork (`guard.ts:997`, `1002-1005`), so every phase of every plan gated in that range inherits the requirement, including a docs phase. This last point is inferred from R4 using the plan-wide effective lane at `guard.ts:481,494`.
2. **Nothing enforces the policy before commit.** `verbs.ts` never references `REQUIRED_CLASSES`, `raiseLane` or R4 (a grep finds nothing). `gate` and `amend` write lines that the guard refuses only at commit time.
3. **The label is not checked in this repository today.** `integration` already sits on `grep`/`test -s` commands in completed plans, for example `p: verify-zhrn 1 output,integration` with `test -f ... && bash scripts/ci/validate-skills.sh` (`.monows/plans/completed/`; grep of `^p: `). R4 only checks that the class names are present (`guard.ts:494`). R7 rejects only literal `true`, `:`, `exit 0`, `echo` and `printf` (`guard.ts:165-175`).
4. **The README's migration premise looks wrong.** The README says existing blocks need a migration (`README.md:91`). But the order check filters `PROOF_CLASSES` down to the classes a line lists (`block.ts:133`), and the hash covers only the literal `classes.join(',')` (`block.ts:115-116`). So existing lines parse and hash the same wherever new names go in the order. Today's lines span `output,unit,integration` (60), `output,unit` (4), `unit,integration` (3) and `output,integration` (2), all unaffected. The irreversible part is the other direction: once an append-only plan in `completed/` (`AGENTS.md` Layout) carries `model`, that name and its position in the order can never leave `PROOF_CLASSES` without making that plan malformed.
5. **The grammar is closed with a single marker version.** `parseBlock` accepts only `zhrn-plan: 1` (`block.ts:73-74`, `228-238`). A new class, a fourth head field (`block.ts:124`) and a new line type (`block.ts:191`) are all malformed to an older binary. The real fork is a grammar change versus none (option A), or a marker bump.

**What an older zhrn does with a new class.** `parseProofSet` returns `p.classes: must be drawn from output,unit,integration` (`block.ts:130-131`). `parseBlock` turns that into `malformed` with a line number (`block.ts:309-310`, `242`). From there:
- **Guard:** refuses with `next: git stash push -u -- <plan>` (`guard.ts:1135-1137`, `248-250`). This happens only when the plan is in the diff (`guard.ts:1063-1073`).
- **Every verb** on that plan (`next`, `status`, `gate`, `amend`, `close`) refuses with `blockMalformed` (`verbs.ts:249-254`).
- **Merge driver:** the consumer's local config runs `zhrn plan merge %O %A %B %P` from PATH (`cli/src/installer/consumer.ts:23`, `367-368`). It refuses on any malformed side (`merge.ts:172-177`), so git leaves a conflict.
- **Trailer prepare:** skips the plan silently (`guard.ts:1164-1165`).
- **Hook:** its "usable" probe is only `zhrn plan --help` (`scripts/install-git-hooks.sh:44-45`, `126-132`). It cannot detect "too old for this class", so the user sees a malformed-line refusal with no upgrade hint.

All of these fail closed, never silently accept. CI in this repository builds zhrn from `cli/` at head (`.github/workflows/cli-ci.yml:162-163`, `185`), so CI is unaffected. Replaying old commits with the new binary is safe for the same reason as point 4.

**Completed plans and the merge driver.** Neither is affected for existing lines. `recordText` and serialization reuse `classes` as written (`merge.ts:28`; `block.ts:196`, `212-220`). `serializeRecord` re-parses, so a binary without the new names throws `BlockFormatError` on a merged block that has them (`block.ts:214-215`, caught at `merge.ts:186-190`).

**Two precedents, which the hypothesis mixes:**
- **`AGENTS.md` path lists.** Lane globs are the union of base and head (`guard.ts:984-986`). Widening is diffed base→head with owner-phrase approval (`guard.ts:931-968`). A deleted head reads as `''`, so every entry counts as removed (`guard.ts:935`). A first add passes because an absent base widens nothing (`guard.ts:927-929`, `933`).
- **`models.json`.** Read at base only: range `base` (`guard.ts:988`), staged fork point (`guard.ts:1025`). Nothing checks widening; only `AGENTS.md` gets `policyWidening` (`guard.ts:974`). Absent or unparseable gives empty lists (`guard.ts:832`, `846-847`), and R8 then fails closed (`guard.ts:281-282`). This is safe because the file is an allowlist: empty means deny.

The proposed file is a requirement list, so the same reader reverses the safety. If absent means "require nothing", as the owner's rule says, a catch-all like `judgePolicyOf` makes invalid JSON fail open. `readBlob` also returns `null` both for "absent" and for "git show failed" (`guard.ts:766-767`).

**Bypasses:**
- **First add.** Absent at base means no requirement. The change that adds the file, and any range whose fork point predates it (`cli-ci.yml:175`; hook `install-git-hooks.sh:153`, `631-632`), gates without it. This matches `AGENTS.md` (`guard.ts:927-929`), but `models.json` instead fails closed on absence.
- **Rename or delete of the policy file.** A fixed path means a rename is a deletion. The base read still enforces it on that change, but from the next fork point on nothing applies unless a new weakening check treats a missing head as removing every entry, as `guard.ts:935` does.
- **Rename of guarded code.** Range mode records both the source and destination paths (`guard.ts:746-747`). Staged lane paths use `--name-only` (`guard.ts:1004`); without `-M`, a rename lists both names (inferred).
- **SELF-GRANT cannot be reused.** It is hard-wired to `pathLists(AGENTS.md)` and fixed phrases (`guard.ts:931-968`), so the JSON file needs a new checker. Its approval line is also declared, not proven (`guard.ts:926`).
- **The file itself is unprotected.** It is in neither the built-in `RISKY_GLOBS` (`guard.ts:122-125`) nor this repository's High-risk list (`AGENTS.md`), so editing it does not raise the lane.
- **Older binaries ignore it silently.** An installed binary that predates the file never reads it: it fails open, the opposite of how old binaries treat the new classes.

## Alternatives

1. **Leading: three closed classes appended after `integration`, plus a path→class JSON read at base.**
   - Cost: a high-risk grammar change in `types.ts`, `block.ts` and `guard.ts` (`AGENTS.md` High-risk `cli/src/plan/**`); a new weakening checker; adding the file to `RISKY_GLOBS`; a fail-closed JSON reader distinct from `judgePolicyOf`; and Lane Matrix prose, since the guard does not read `check.md` (`skills/stages/check/references/check.md:3-5`).
   - Rules out: an older binary touching any plan that uses the names, and ever retiring or reordering the names.
   - Buys: a label requirement only (`guard.ts:494`).
2. **Option A: no grammar change.** Formal commands go inside `unit` or `integration`, with `--expect pass` and `--expect violation` on one line (`README.md:84-90`).
   - Cost: none on high-risk paths.
   - Rules out: any lane or path requirement (`README.md:90`). The owner already declined this (`README.md:92`, `129`).
3. **Requirement bound to command shape instead of a label.** Keep `PROOF_CLASSES`. The JSON file maps a glob to a required wrapper invocation, for example a `formal-check --expect pass` command and a `--expect violation` command in the current proof set (`README.md:68`, `100`). R4 then checks `set.proofs`, not `set.classes`.
   - Cost: a new guard rule (high-risk) and coupling to one wrapper name. Old binaries keep working, because the `p:` grammar is unchanged and they run the command (`block.ts:136-141`).
   - Rules out: tools that cannot run under the wrapper, and coverage labels in the block. The README's anti-vacuity pair becomes deterministic where a label cannot.
4. **Separate kind field or record** (`k: <phase> <seq> model`, or a fourth `p:` head field).
   - Cost: the same old-binary break (`block.ts:124`, `191`). Including it in the hash re-defines `proofSetHash`; leaving it out lets the label change without re-judging.
   - Keeps two axes apart: the existing classes name scope (output, unit, integration), while `property`/`model`/`proof` name coverage method, and `property` is layer 3, the same as unit (`README.md:40`).
   - Rules out: a single ordered list mixing axes, such as `unit,property` on one property-based unit test.
5. **Open labels:** `<classes>` accepts any `[a-z][a-z-]*`, with the canonical order defined by sort or by the policy file.
   - Cost: one grammar change now instead of one per new label. The README table already lists `conformance` and `monitor` (`README.md:35-36`), and the pilot that would decide which labels matter has not run (`README.md:120`). Typo detection is lost unless the policy file declares the vocabulary.
   - Rules out: a zhrn-wide fixed meaning per name.
6. **Requirement in `AGENTS.md`** next to `- High-risk paths:`, for example `- Model-check paths:`.
   - Cost: it contradicts the owner decision ("no text added to AGENTS.md").
   - Reuses `pathLists`, base∪head reading (`guard.ts:984`), `policyWidening` with owner-phrase approval (`guard.ts:931-968`) and automatic lane raising, since `AGENTS.md` is in `RISKY_GLOBS` (`guard.ts:123`).
   - Rules out: structured per-entry fields such as the bound N or the tool.
7. **Marker bump to `zhrn-plan: 2`** for any grammar change.
   - Cost: an old binary reads an unknown marker as `absent` (`block.ts:237-238`), which is worse than `malformed`. It sends the plan to the old-shape path (`guard.ts:1138-1141`, inferred) and lets `migrate` or `new` add a second block (`block.ts:229-230`).
   - Rules out: nothing new. It shows that versioning does not soften option 1.

## Strongest counterargument

Option 1 buys a requirement the guard can only check as a word, and pays for it with a permanent, fleet-wide grammar fork.

R4 is satisfied by any `p:` line that lists `model` (`guard.ts:494`). The commands are free text, R7 rejects only literal no-ops (`guard.ts:165-175`), and this repository's own history already shows `integration` attached to `grep` and `test -f` commands (completed `p: verify-zhrn 1 output,integration` and `p: cutover 1 output,integration`). So "cli/src/plan/** requires model" adds one token to a line, not a model check. The README admits the label is declared, not proven (`README.md:108`). `AGENTS.md` "Enforcing rules" asks that checkable requirements be enforced deterministically, and the checkable part (the wrapper's `--expect violation` outcome, `README.md:68`, `100-101`) lives in the commands, which option 1 never inspects.

On the other side of the ledger:
- **Every older binary breaks on plans that use the names.** Installed hooks, `next`/`status`/`gate` and the consumer merge driver all refuse (`block.ts:130-131` → `guard.ts:1136-1137`, `verbs.ts:251-253`, `merge.ts:176-177`), behind a hook probe that cannot name the cause (`install-git-hooks.sh:44-45`).
- **An older binary silently ignores the policy file** (inferred: no code reads it before this change).
- **Planless changes escape** (`guard.ts:975-978`), and `gate`/`amend` give no early warning (`verbs.ts`, no R4).
- **The file is unprotected unless more machinery is added:** it is not in `RISKY_GLOBS` (`guard.ts:122-125`), SELF-GRANT cannot be reused (`guard.ts:931-968`), and the `models.json` reader fails open when its semantics are flipped (`guard.ts:832`, `846-847`).
- **The names freeze before the pilot that should choose them** (`README.md:120`), in a list that mixes the scope and coverage axes (`README.md:40`). Once one completed plan uses a name, it cannot be undone (`AGENTS.md` APPEND-ONLY).

## Reversal conditions

- **Option 3 or 2 wins** if the pilot (`README.md:120`) shows the useful signal is the `--expect pass`/`--expect violation` pair, not the tool family. The label would then add nothing the command check lacks.
- **Option 5 wins** if more than three coverage labels are wanted within a release or two (`conformance`, `monitor`, `README.md:35-36`). One open-grammar change beats repeated closed bumps.
- **Option 6 wins**, or option 1 must copy its protections, if the owner accepts a line in `AGENTS.md`, or if the JSON file cannot be added to `RISKY_GLOBS` and given a SELF-GRANT-style checker before it ships.
- **Option 1's old-binary cost shrinks** if consumers keep zhrn current (for example, if `reinstall-all.sh` runs on a schedule, or the hook compares the binary's version with the repository's), or if consumer CI always builds zhrn from source as this repository's does (`cli-ci.yml:162-163`).
- **Option 4 wins** if property-based unit tests (both `unit` and `property`) are common, since mixing the axes would force awkward pairs.
- **The guard needs an enforcement point outside plans** if planless changes to covered paths are common in consumers (`guard.ts:975-978`). Otherwise the policy's coverage is partial whichever option is chosen.
- **The default must change** if invalid or unreadable policy JSON at base has to fail closed while "absent" stays fail-open. That needs a reader that tells "absent" from "read failed", which `readBlob` does not (`guard.ts:766-767`).

## Evidence gaps

- **Released binary versions in consumers.** Not checked: whether any released zhrn carries `plan` at all. The CI comment says "no release carries `plan`" (`cli-ci.yml:146-147`). If so, the "older installed binary" population is only dev builds, and the old-binary cost is smaller than argued.
- **Consumer CI.** Not checked: whether consumer CI templates run `zhrn plan guard --range` with a source-built or a pinned binary. This decides who enforces the policy file at all.
- **Staged rename handling.** Not run: whether `git diff --name-only from...HEAD` (`guard.ts:1004`) lists both names of a rename under the user's `diff.renames` config. Marked inferred.
- **Old-shape plans.** Not traced: `checkOldShape` for an unknown marker after a hypothetical version bump (`guard.ts:1141`), and whether old-shape `proof_classes:` with new names (`guard.ts:679-681`, `migrate.ts:143-148`) would be accepted or dropped during migration.
- **Old-binary refusals not exercised.** No old binary was run against a new-class block; the refusal paths are read from code only.
- **Plan-wide requirement.** Not verified that the requirement would apply to every phase of a plan, not only the phase whose diff touched the path. R4 uses the plan's effective lane (`guard.ts:481`), but the new policy's exact hook point is undesigned.
