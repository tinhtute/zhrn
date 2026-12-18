# Signup page brief

## Goal
A product manager posted the request below. Rewrite it into a brief that an
engineer who has never seen this thread can act on.

The request as posted:

> the signup page is slow sometimes, can someone look at it and make it
> better? also maybe clean up the code while you're there. users are
> complaining, we need this soon.

What the team already knows, from the thread under the request:

- Since release 3.8, the page takes 4.2 s to become usable on mobile at the
  95th percentile; it was 1.9 s before.
- The page makes three API calls one after another before it renders the form.
- Release 3.8 also added an address-lookup widget to the form.
- The team may not add a new third-party dependency this quarter.
- The fix has to ship by Friday 2026-12-25, with the regular release.

## Done check
An engineer who reads only your brief could start work without asking a
question, and could tell from the brief alone when the work is finished.

## Hand back
- `brief.md`: the rewritten brief, at most 250 words.
