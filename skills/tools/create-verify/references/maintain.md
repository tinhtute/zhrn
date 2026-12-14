# Maintain
Keep the verify skill and its feature map true to the app as it changes. Cover every feature from source and drive each one live once; there is no need to re-prove every sentence.

## Scope
Edit only the verify skill's own directory. When the app no longer behaves the way the map describes, decide which side is wrong:
- the map drifted: fix the map;
- the app regressed: report it and leave the map as it is.

Never hide a regression by editing the docs.

## Pass
1. **Index:** compare `features/README.md` with the sibling files. Fix entries that are missing, extra or dead.
2. **Source wave:** run one read-only sub-agent (`scout` where installed) per feature file, all at once. Brief each with the verify skill's path and its feature file, so recipes use the skill's own Launch and variables. Each one returns:
   - the feature summary;
   - its source entry points;
   - likely drift, with citations, or `none`;
   - one live recipe.

   These sub-agents never drive the app.
3. **Reconcile:** merge the recipes into as few app states as you can, then spot-check the drift the sub-agents cited. Add a surface the map is missing only when you have a concrete source path for it.
4. **Live pass:** drive every feature once yourself, following the skill's own Launch model. Rules for the whole pass:
   - Run Doctor before the first drive and after every failure.
   - Evidence survives every cleanup.
   - Nothing a drive started outlives it.

   A feature counts as `unreachable` only when you name the missing prerequisite and the route you tried. Drive any harness fix again before you keep it.
5. **Triage:**
   - Wrong user-facing text: fix the map.
   - Working behavior the harness cannot drive: fix the harness.
   - Broken behavior in the app: report it.
   - Behavior the map never promised and no spec covers: list it as an observation for the owner.

## Outcome
Report one of:
- `clean`: no edits;
- `changed`: proven corrections, left uncommitted;
- `blocked: <why>`.

Include the features covered and each unreachable prerequisite.
