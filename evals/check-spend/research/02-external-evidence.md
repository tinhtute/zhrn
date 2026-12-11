# External evidence

1. **Deterministic structure beats a free-roaming reviewer.** OpenCodeReview picks files and criteria with rules, gives the reviewer a curated tool set instead of open bash, and adds a reflector that sees only the diff. It reaches up to 2.17x higher SEM-F1 than the same model under Claude Code (25.10% vs 11.57%) and uses 5–15x fewer tokens. Unbounded bash causes a "token snowball". [arxiv 2608.09290]
2. **More reviewers don't pay off.** Adding nine specialist agents ("heavy mode") raised recall by 9.9 points but cost 2.5x as much and lowered precision by 7 points. Sonnet 5.5 had higher precision than Opus 5.5 (57.0% vs 52.6%) at a lower cost per PR ($0.542 vs $0.715). The sample is small: 30 PRs, about ±20 points of recall. [kodus.io benchmark]
3. **In production, review costs about as much as implementation.** One issue-to-merge pipeline measured review at 0.94–1.6x implementation cost. Implementation was only 31% of the agent bill. DoorDash's lesson is restraint: a cheap scout flags candidates and deeper reviewers drop the claims that don't hold up. Another study found that ten reviewers unanimously endorsed a false positive that a single executable test killed. [arxiv 2612.01448]
4. **Split recall from precision, validate against a schema, and compute deterministically whatever you can.** Validate each finding against a source of truth and send malformed output back to the model to fix. [G-Research]
5. **Cascades work.** Running the cheap model first and escalating to an expensive one only when it's unsure reports 2–4x lower cost. FrugalGPT claims up to 98% savings. [search snippets only; not fetched, not verified]
6. **Claude Code already has the levers.** Sub-agents accept `model`, `maxTurns`, `effort`, `omitClaudeMd`, `background` and `skills`. Every sub-agent re-reads CLAUDE.md and its skills, and pays that start-up cost again for each parallel instance. [code.claude.com/docs/en/sub-agents]

## Sources

- https://arxiv.org/html/2608.09290v1 (fetched, TinyFish)
- https://kodus.io/en/best-llms-for-code-review/ (fetched, TinyFish)
- https://arxiv.org/html/2612.01448 (fetched, TinyFish)
- https://www.gresearch.com/news/building-a-code-review-tool-the-llm-patterns-that-actually-work/ (fetched, TinyFish)
- https://code.claude.com/docs/en/sub-agents (fetched, TinyFish)
- FrugalGPT and RouteLLM figures: search result snippets only (TinyFish search)

---
[Summary](README.md) · [Baseline](01-baseline.md) · [External evidence](02-external-evidence.md) · [Proposals](03-proposals.md) · [Estimate](04-estimate.md)
