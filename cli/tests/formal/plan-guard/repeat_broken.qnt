// Quint, broken variant: repeatRefusal is dropped, so amend A -> B -> A after an approval of A
// makes phaseDone true on a set nobody judged. `inv` must fail.
// @base repeat.qnt
// @mutate ["pure val GUARD = true", "pure val GUARD = false"]
