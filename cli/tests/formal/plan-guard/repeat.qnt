// Quint, pass variant: a hand model of the repeat rule in cli/src/plan/guard.ts
// (checkBlock repeatRefusal, guard.ts:630-647) and phaseDone (trailer.ts:24-30).
// Coverage: hand model, randomized simulation, one phase, one branch (not the real code;
// no merge parents, and every v line counts as committed).
// ps: the phase's proof-set hashes in seq order. vs: its approvable v lines as
// (hash named, seq of the current set when the line was judged).
// @quint --max-samples=2000 --max-steps=10
module repeat {
  pure val GUARD = true
  pure val HASHES = Set(0, 1, 2)

  var ps: List[int]
  var vs: List[(int, int)]

  def current = ps[length(ps) - 1]
  def lastV = vs[length(vs) - 1]
  // phaseDone: the last approvable v line names the current set's hash.
  def done = length(vs) > 0 and lastV._1 == current
  // repeatRefusal: a new current set may not repeat a hash the last approvable line names.
  def refused(h: int): bool = GUARD and length(vs) > 0 and lastV._1 == h and ps.indices().exists(i => ps[i] == h)

  action init = all { ps' = List(0), vs' = List() }

  action amend = {
    nondet h = HASHES.oneOf()
    all { length(ps) < 5, current != h, not(refused(h)), ps' = ps.append(h), vs' = vs }
  }

  // A verb judges the current set only.
  action judge = all { length(vs) < 4, vs' = vs.append((current, length(ps) - 1)), ps' = ps }

  action step = any { amend, judge, all { ps' = ps, vs' = vs } }

  // Done means the current set itself was judged, not an older set with the same hash.
  val inv = not(done) or lastV._2 == length(ps) - 1
}
