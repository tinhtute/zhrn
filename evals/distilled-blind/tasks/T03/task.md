# Read a pull request description for claims it cannot back

## Goal
Before this pull request is merged, find each claim in its description that
the material below does not support.

The description:

> ## Summary
> Moves the session cache from an in-process dict to Redis.
>
> - Cuts p99 API latency by 40%.
> - Fixes the memory leak from issue #812.
> - No behaviour change for existing users.
> - CI is green on all platforms.
> - Redis already runs for the billing service, so this needs no new
>   infrastructure.

The material:

- Diff summary: `src/session/cache.py` +88 −41; `config/default.yaml` +3,
  adding `session.redis_url` with no default value; nothing else changed.
- CI summary for the head commit: linux passed, macos passed, windows skipped.
- Author's note in the thread: "on staging, p99 went from 310 ms to 290 ms
  over one hour".
- Issue #812: "memory of the worker process grows about 200 MB a day". The
  diff does not touch the worker process.
- Nothing in the material mentions the billing service.

## Done check
Every factual claim in the description appears in your list with one status
(supported, unsupported or contradicted) and the line of material that
decides it, or the word "none" where no line does.

## Hand back
- `review.md`: the list of claims with status and material line, then at
  most three sentences the author should change before merging.
