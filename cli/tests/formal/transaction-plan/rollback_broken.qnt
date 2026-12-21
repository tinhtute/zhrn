// Quint, broken variant: restoreBackups no longer unlinks a target that did not exist
// before the plan, so a file the plan created survives the rollback. `inv` must fail.
// @base rollback.qnt
// @mutate ["pure val BROKEN = false", "pure val BROKEN = true"]
