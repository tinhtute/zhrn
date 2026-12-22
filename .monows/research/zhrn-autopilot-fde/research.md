# What to take from pstack and Matt Pocock's skills for FDE work

Read on 2026-12-22 against zhrn `8e6b5350` (0.49.0). This is the evidence behind [plan.md](plan.md), which holds the current design. In the tables, "Mandate" became the `until:` and `roles:` lines and "Ask" became the `a:` lines of plan 3b.

## What still needs the owner

Source: the project's saved sessions, 2026-12-08 to 2026-12-21, when 39 PRs were merged. One `/eval-builder` session is left out because it is not a zhrn flow.

**What the owner typed after the opening request: 48 messages in 8 sessions**

| What it said | Count | "How far?" value that would cover it |
|---|---|---|
| Push or open the PR | 5 | `pr` |
| Merge | 4 | `merged` |
| Release or install | 5 | `live` |
| Clean up branches and worktrees | 5 | `merged`, if a run also removes what it created |
| Keep going | 9 | a loop that follows `next` |
| Wait for another session, then continue | 2 | none |
| A new request, question or design choice | 18 | none |

At most 28 of the 48 are go-aheads that one answer at lock could have covered. The real number is lower: some were about work from another session or agent (#419, #426), and a PR on an always-review path still needs one. Also, 14 of the 19 delivery messages come from two sessions on one day, 2026-12-14.

**What zhrn asked through the question tool: 32 questions.** 17 came before a run. 15 interrupted one:

| Cause | Count | Today |
|---|---|---|
| zhrn's rules clashed or refused | 8 | 6 fixed since; 2 remain (work that arrives after a plan is closed) |
| Permission to push, commit or update other repositories | 3 | open |
| A step only a person can do (accept a trust prompt) | 2 | open |
| Scope changed by a review | 1 | a real decision |
| Resume after a session died | 1 | open |

Three supporting facts:

- **The stop is by design.** `skills/poteto/playbooks/ship.md:2` calls landing an "optional add-on, outside the core lifecycle", which ends at a commit or an opened PR.
- **Landing is quick once asked.** Median open-to-merge over the last 200 PRs is 14 minutes; 64 minutes for the 46 PRs over 400 lines; the slowest tenth take 229 minutes or more. The cost is the owner's attention, not the wait.
- **`zhrn plan next` offers one phase at a time.** In a throwaway repository with independent phases `a` and `b`, after `zhrn plan block a` it prints only `a BLOCKED; next: zhrn plan unblock a`. `zhrn plan status` does show `b open`, so the information exists, but a loop that follows `next` would stop.

Limits: one reader sorted the messages by hand, so the split is approximate. What the owner typed inside T3 Code is not visible here; at least three such nudges reached these sessions second-hand. Waiting time was not measured. The 39 PRs include some opened by other agents.

## "For the FDE role" can mean two things

1. **zhrn helps a person who is an FDE** run several customer repositories. Agents build and ship; the person owns discovery and acceptance.
2. **The agents are the FDE**, discovery included.

The owner chose the first. In the one study found (arXiv 2611.03551, one enterprise case; only the abstract, limitations and conclusion were read), agents recovered 60% of the requirements the customer held back, 21% of what the customer did say never reached the final document, and 25% of delivery runs met every acceptance criterion. Its authors recommend that a person reviews the requirements and the plan.

## What to take

### pstack (`cursor/plugins`, 0.15.51, the version zhrn already pins)

| Idea | Verdict | Why |
|---|---|---|
| Overnight contract: goal, finish condition, permissions, escape hatch | adopt | becomes the Mandate; aims at the delivery messages and permission questions |
| `autonomous-run`: never relax the finish condition; change approach at a plateau | adapt | becomes the rules of the one loop; the finish condition is the phase's proof set, so no new field |
| `watch-pr` decision types: blocker, waiting, ready, merged | adapt | the delivery steps need them; take the types, not the 2,467-line watcher |
| `ketchup`: a list of calls waiting on the owner, with pick, evidence and risk | adapt | becomes `plan asks` |
| Patch-id rule: keep a verdict after a clean rebase | already here as prose | move it into code |
| `show-me-your-work` decision TSV | reject | a second log beside the plan; its cross-vendor review is already rejected in the upstream ledger |
| `figure-it-out`, `architect` | reject | `brainstorm`, `to-plan` and `think` cover them |
| Benny: issue report to draft PR | later | needs an always-on trigger; decide once the loop works |

### Matt Pocock's skills (`6634aff`; `hunt` and `think` already merge eight of them)

| Idea | Verdict | Why |
|---|---|---|
| "A run never waits for a human": it ends, and the answer starts the next run | adopt | the core rule of the loop |
| "Push right": do all possible work first, then ask once with a short brief | adopt | sets when and how an Ask is written |
| Ready set over a task graph (`implement-spec`) | adopt | zhrn has the `after` edges but `next` offers one phase |
| `wizard`: scripts for steps only a person can do | adapt | an Ask of type *do* carries the exact command and the check that proves it |
| `to-questionnaire` | adapt | the same Ask, addressed to a customer role |
| Behaviour-level agent brief (`triage`) | adapt | goes into the worker brief template |
| `needs-triage` and `ready-for-agent` labels, `.out-of-scope/` | reject | ready is computed; non-goals already record refusals |

### FDE sources

| Idea | Verdict | Source |
|---|---|---|
| Tests passing, released, and accepted by the customer are three different facts | adopt: a verdict, the `live` command, an accept answer | FDEOps |
| Every outside service has a stand-in, so missing credentials never block | adopt: a PROJECT.md line | apeg.dev |
| Week one ships the smallest slice through the whole pipeline | adopt: the first phase of an engagement plan | apeg.dev |
| The handover names a person for each remaining step | adapt: `handoff` prints the open asks | apeg.dev |
| A catalog of 65 role-specific skills | reject: zhrn's value is executable checks, not role text | rpraharaj |

## Sources

| Source | Fetched through |
|---|---|
| https://github.com/cursor/plugins (`pstack/`, `0e62c98`) | git clone |
| https://github.com/mattpocock/skills (`6634aff`) | git clone; `ea` and `code-review` not read in detail |
| https://openai.com/careers/forward-deployed-engineer-(fde)-sf-san-francisco | local; background for the role, no idea taken directly |
| https://fdeops.io | local |
| https://github.com/rpraharaj/forward-deployed-engineer | `gh api`, README only |
| https://arxiv.org/pdf/2611.03551v1 | curl and pdftotext; abstract, limitations, conclusion |
| https://apeg.dev/forward-deployed-engineer/how-it-runs | local; one person's account |
| zhrn plans, code and saved sessions | local |
