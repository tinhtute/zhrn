// Quint, pass variant: a hand model of executeTransaction's rollback in
// cli/src/transaction/plan.ts. Coverage: hand model, randomized simulation (not the
// real code). Two files a and b (0 absent, 1 old bytes, 2 new bytes); a plan of two
// writes or removes on distinct targets (validatePlan: one op per target), each
// backed up first; it may abort after any step, and restoreBackups then runs in
// reverse: a target that existed gets its old bytes back, one that did not is unlinked.
// `inv`: a failed plan leaves the files as they were.
// @quint --max-samples=2000 --max-steps=4
module rollback {
  type Op = { kind: str, path: str }
  pure val PATHS = Set("a", "b")
  pure val BROKEN = false

  var fs: str -> int
  var init0: str -> int
  var ops: List[Op]
  var i: int
  var backups: List[{ path: str, existed: bool, old: int }]
  var phase: str

  action init = {
    nondet a0 = Set(0, 1).oneOf()
    nondet b0 = Set(0, 1).oneOf()
    nondet o1 = tuples(Set("W", "R"), PATHS).oneOf()
    nondet o2 = tuples(Set("W", "R"), PATHS).oneOf()
    val start = Map("a" -> a0, "b" -> b0)
    all {
      o1._2 != o2._2,
      fs' = start,
      init0' = start,
      ops' = [{ kind: o1._1, path: o1._2 }, { kind: o2._1, path: o2._2 }],
      i' = 0,
      phase' = "run",
      backups' = [{ path: o1._2, existed: start.get(o1._2) != 0, old: start.get(o1._2) },
                  { path: o2._2, existed: start.get(o2._2) != 0, old: start.get(o2._2) }],
    }
  }

  action applyOp = all {
    phase == "run",
    i < ops.length(),
    val o = ops[i]
    fs' = fs.set(o.path, if (o.kind == "W") 2 else 0),
    i' = i + 1,
    phase' = if (i + 1 == ops.length()) "done" else "run",
    init0' = init0, ops' = ops, backups' = backups,
  }

  // A step fails: restoreBackups walks the backups in reverse.
  action abort = all {
    phase == "run",
    fs' = backups.foldr(fs, (b, acc) =>
      if (b.existed) acc.set(b.path, b.old)
      else if (BROKEN) acc else acc.set(b.path, 0)),
    phase' = "failed",
    i' = i, init0' = init0, ops' = ops, backups' = backups,
  }

  action stutter = all { phase != "run", fs' = fs, init0' = init0, ops' = ops, i' = i, backups' = backups, phase' = phase }

  action step = any { applyOp, abort, stutter }

  val inv = phase == "failed" implies fs == init0
}
