// Quint, broken variant: on a clash the first side wins instead of refusing,
// so the result depends on argument order. `inv` (commutative) must fail.
// @base merge.qnt
// @mutate ["if (clash(x, y)) (false, Set()) else (true, x.union(y))", "(true, x.union(y.filter(t => not(keysOf(x).contains(t._1)))))"]
