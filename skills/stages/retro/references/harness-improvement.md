# Harness improvement — {slug}
Only when a `retro` fix runs in experiment mode: `zstack-cli plan new harness-improvement-{slug} --lane <lane>` writes the draft (the guard refuses a plan without a block); copy this text under its block. Once the native proof exists, add it with `zstack-cli plan new harness-improvement-{slug} --phase main --classes <c> --proof '<command>'` and gate it; close the plan when Decision is set.
## Baseline
- representative job:
- accepted outcome:
- concrete failure and evidence:
- human steering required:
- worker / revision / tools:

## Gap owner
- earliest gap: context | capability | domain | authority | proof | environment
- assigned owner: repository-harness | consumer repo | environment | human

## Intervention
```
If <smallest change> is added at <owner>, then a fresh agent will
<observable change> on <representative job>, because <mechanism>.
Evidence that would weaken this:
Maintenance owner and removal condition:
```
## Native proof
- command:
- result:

## Fresh rerun
- different session: yes | no
- Decision: pending fresh rerun | keep | revise | remove
- comparison:

Do not claim the harness improved while Decision is `pending fresh rerun`.
