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
  /// "open", "closed" or "abandoned"
  var end: str
  /// true once a verb ran on a closed or abandoned plan
  var late: bool

  def done(ph: str): bool = vl.get(ph).verdict == "APPROVED" and vl.get(ph).judged == pseq.get(ph)
  def laneOk(ph: str): bool = Set("gate", "full").contains(vl.get(ph).mode)
  def blocked(ph: str): bool = vl.get(ph).verdict == "BLOCKED"

  action init = all {
    pseq' = Map("a" -> 1, "b" -> 1),
    vl' = Map("a" -> NONE, "b" -> NONE),
    end' = "open",
    late' = false,
  }

  action amend(ph: str): bool = all {
    end == "open", pseq.get(ph) < 3,
    pseq' = pseq.set(ph, pseq.get(ph) + 1), vl' = vl, end' = end, late' = (late or end != "open"),
  }
  action gate(ph: str, verdict: str, mode: str): bool = all {
    end == "open", not(blocked(ph)), AFTER.get(ph).forall(d => done(d)),
    vl' = vl.set(ph, { verdict: verdict, judged: pseq.get(ph), mode: mode }), pseq' = pseq, end' = end, late' = (late or end != "open"),
  }
  action block(ph: str): bool = all {
    end == "open", not(blocked(ph)),
    vl' = vl.set(ph, { verdict: "BLOCKED", judged: 0, mode: "none" }), pseq' = pseq, end' = end, late' = (late or end != "open"),
  }
  action unblock(ph: str): bool = all {
    end == "open", blocked(ph),
    vl' = vl.set(ph, { verdict: "UNBLOCKED", judged: 0, mode: "none" }), pseq' = pseq, end' = end, late' = (late or end != "open"),
  }
  action close: bool = all {
    end == "open", PHASES.forall(ph => done(ph) and laneOk(ph)),
    end' = "closed", pseq' = pseq, vl' = vl, late' = (late or end != "open"),
  }
  // The owner's decision, not a verdict: no phase is checked.
  action abandon: bool = all {
    end == "open",
    end' = "abandoned", pseq' = pseq, vl' = vl, late' = (late or end != "open"),
  }
  action stay: bool = all { pseq' = pseq, vl' = vl, end' = end, late' = late }

  action step = {
    nondet ph = PHASES.oneOf()
    nondet verdict = Set("APPROVED", "REQUEST_CHANGES").oneOf()
    nondet mode = Set("gate", "full", "bounded").oneOf()
    any { amend(ph), gate(ph, verdict, mode), block(ph), unblock(ph), close, abandon, stay }
  }

  // A closed plan stays closable, and no verb runs after close or abandon.
  val inv = not(late) and (end == "closed" implies PHASES.forall(ph => done(ph) and laneOk(ph)))
}
