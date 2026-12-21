// Quint, pass variant: a hand model of the block union in cli/src/plan/merge.ts.
// Coverage: hand model, randomized simulation (not the real code). A record is
// (key, bytes); each side holds at most one record per key, as a parsed block does.
// The union keeps every key from either side; the same key with different bytes
// refuses (merge.ts "duplicate seq with different bytes").
// @quint --max-samples=2000 --max-steps=8
module merge {
  pure val KEYS = Set(0, 1, 2)
  pure val BYTES = Set(0, 1)

  var a: Set[(int, int)]
  var b: Set[(int, int)]

  pure def keysOf(s: Set[(int, int)]): Set[int] = s.map(r => r._1)
  pure def clash(x: Set[(int, int)], y: Set[(int, int)]): bool =
    tuples(x, y).exists(p => p._1._1 == p._2._1 and p._1._2 != p._2._2)
  // (ok, records): the merge verdict and, when ok, the merged records
  pure def mergeSides(x: Set[(int, int)], y: Set[(int, int)]): (bool, Set[(int, int)]) =
    if (clash(x, y)) (false, Set()) else (true, x.union(y))

  action init = all { a' = Set(), b' = Set() }

  action step = {
    nondet k = KEYS.oneOf()
    nondet v = BYTES.oneOf()
    any {
      all { not(keysOf(a).contains(k)), a' = a.union(Set((k, v))), b' = b },
      all { not(keysOf(b).contains(k)), b' = b.union(Set((k, v))), a' = a },
      all { a' = a, b' = b },
    }
  }

  val commutative = mergeSides(a, b) == mergeSides(b, a)
  val keepsAll = not(mergeSides(a, b)._1) or keysOf(mergeSides(a, b)._2) == keysOf(a).union(keysOf(b))
  val inv = commutative and keepsAll
}
