# check panel

## Sub-features
- `zstack-cli check panel --base S --head S --budget N R...`: merges up to 3 reviewer report JSONs into one verdict. Findings are deduplicated by file and line (within 3 lines) and tagged `agreed: k/n`. Reports with a sha mismatch, a bad status or over budget are rejected. Prints JSON to stdout and `panel: <state>` to stderr.

## How to get to it (user POV)
The `interrogate` skill (`references/panel.md`) spawns 2–3 adversaries, each writing a report file, and merges them with this command.

## Driving it with zstack-cli
Report shape (one per reviewer):
```json
{"reviewer":"r1","model":"m","base_sha":"aaaa…(40)","head_sha":"bbbb…(40)","tokens":100,"status":"ok",
 "findings":[{"axis":"Standards","file":"src/a.ts","line_start":10,"line_end":10,"severity":"major","evidence":"r1 saw it"}]}
```
```bash
zstack-cli check panel --base $A --head $B --budget 1000 r1.json r2.json r3.json   # rc 0; stdout '"agreed": "2/3"'; stderr "panel: ok"
zstack-cli check panel --base $A --head $OTHER --budget 1000 r1.json r2.json       # rc 0; stderr "panel: degraded (0/2)"; '"reason": "sha mismatch"'
```

## Gotchas
- A degraded panel still exits 0. Assert on the `panel:` stderr line and the `rejected` array.
- `axis` is `Spec` or `Standards`. `severity` is `critical`, `major` or `minor`. A `Spec` finding may carry `req_id`.
- The output follows Python's `json.dump(indent=2)` byte for byte (golden parity with the retired script). Compare exact bytes only against `cli/tests/fixtures/check/panel-merge-cases`.
