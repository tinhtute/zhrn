// Quint, broken variant: amend no longer refuses on a closed plan, so a closed
// plan can end with a stale phase. `inv` must fail.
// @base verbs.qnt
// @mutate ["not(closed), pseq.get(ph) < 3,", "pseq.get(ph) < 3,"]
