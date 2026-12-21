// Quint, pass variant: a hand model of the plan verbs in cli/src/plan/verbs.ts
// (normal lane). Coverage: hand model, randomized simulation (not the real code).
// Phases a and b, b after a. A phase is done when its last v line is APPROVED on
// its current proof set; it is lane-ok when that v line's mode is gate or full.
// Each verb carries the guards verbs.ts applies before it appends a record.
// @quint --max-samples=2000 --max-steps=12
module verbs {
  pure val PHASES = Set("a", "b")
  pure val AFTER = Map("a" -> Set(), "b" -> Set("a"))
  pure val NONE = { verdict: "NONE", judged: 0, mode: "none" }

  var pseq: str -> int
  var vl: str -> { verdict: str, judged: int, mode: str }
  var closed: bool

  def done(ph: str): bool = vl.get(ph).verdict == "APPROVED" and vl.get(ph).judged == pseq.get(ph)
  def laneOk(ph: str): bool = Set("gate", "full").contains(vl.get(ph).mode)
  def blocked(ph: str): bool = vl.get(ph).verdict == "BLOCKED"

  action init = all {
    pseq' = Map("a" -> 1, "b" -> 1),
    vl' = Map("a" -> NONE, "b" -> NONE),
    closed' = false,
  }

  action amend(ph: str): bool = all {
    not(closed), pseq.get(ph) < 3,
    pseq' = pseq.set(ph, pseq.get(ph) + 1), vl' = vl, closed' = closed,
  }
  action gate(ph: str, verdict: str, mode: str): bool = all {
    not(closed), not(blocked(ph)), AFTER.get(ph).forall(d => done(d)),
    vl' = vl.set(ph, { verdict: verdict, judged: pseq.get(ph), mode: mode }), pseq' = pseq, closed' = closed,
  }
  action block(ph: str): bool = all {
    not(closed), not(blocked(ph)),
    vl' = vl.set(ph, { verdict: "BLOCKED", judged: 0, mode: "none" }), pseq' = pseq, closed' = closed,
  }
  action unblock(ph: str): bool = all {
    not(closed), blocked(ph),
    vl' = vl.set(ph, { verdict: "UNBLOCKED", judged: 0, mode: "none" }), pseq' = pseq, closed' = closed,
  }
  action close: bool = all {
    not(closed), PHASES.forall(ph => done(ph) and laneOk(ph)),
    closed' = true, pseq' = pseq, vl' = vl,
  }
  action stay: bool = all { pseq' = pseq, vl' = vl, closed' = closed }

  action step = {
    nondet ph = PHASES.oneOf()
    nondet verdict = Set("APPROVED", "REQUEST_CHANGES").oneOf()
    nondet mode = Set("gate", "full", "bounded").oneOf()
    any { amend(ph), gate(ph, verdict, mode), block(ph), unblock(ph), close, stay }
  }

  // A closed plan stays closable: no verb changes it after close.
  val inv = closed implies PHASES.forall(ph => done(ph) and laneOk(ph))
}
