# Maintain
Keep a domain's checks true to its code. The pass itself is read-only; an edit needs the same OK per repository as `create`, and goes on a branch.

## Pass
1. **Records.** Compare the globs and commands in the policy entry, the rule file and the verify skill. The policy entry is the one `zstack-cli` enforces.
2. **Scope.** List files added, moved or deleted under the area since the verify skill last changed. Each new file matches a glob, or the verify skill says why it needs none.
3. **Run.** Run every command. Each broken variant is still refused as a violation, not as a crash.
4. **Break it.** In a scratch copy, break one promise in the source and run the pass check. Pick a different promise from the last audit.
5. **Models.** Read each hand-written model beside the functions it names. A pass says little here: the model does not read the code, and `--synced` shows only that its sources are the ones someone last compared. Check that its property test on the real code still exists.
6. **Promises.** Compare the promise table with the spec, the tests and the changes since. Note a promise that has no check.
7. **Tools.** The TLA-ts version is still exact. Before a new version, read its licence again.

## When something differs
| What differs | Do |
|---|---|
| a record, a path, a replacement text that no longer matches | fix it, then run the commands again |
| a hand-written model behind the code | update the model and its broken variant, then the digest after `--synced` in all three records; never the digest alone |
| a new promise without a check | add the check as in [create.md](create.md) steps 4 to 7 |
| the code breaks a promise | bug: report the smallest failing input; change neither the property nor the code |
| the promise itself changed | blocked until the owner states the new one |

Never weaken a property: no narrower input, fewer runs, looser bound, dropped case or removed glob to reach a pass. The plan guard refuses a removed domain, glob, class or check without the owner's decision line in the plan. A weaker test file gets past it, so the reviewer needs to hear about any property that changed.

## Outcome
End with exactly one:
- `in sync`: no edits, every command ran as expected;
- `updated`: what changed, with the commands run again on the committed branch;
- `bug: <promise>`: the code breaks it, with the failing input;
- `blocked: <what is needed>`: a decision, a tool or an OK that is missing.

Add the time of each command, the promise broken in step 4, and any gap left open.
