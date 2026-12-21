// Quint, pass variant: a hand model of the TeamworkRuntime lifecycle that
// cli/src/teamwork/mock.ts implements and conformance.ts exercises.
// Coverage: hand model, randomized simulation (not the real code). Two session
// ids; each is missing, idle or stopped, with a count of persisted turns.
// spawn persists its prompt; send persists one turn and is refused while stopped
// ("use pickup"); stop keeps the turns; pickup only from stopped, persisting its prompt.
// @quint --max-samples=2000 --max-steps=10
module mock {
  pure val IDS = Set(1, 2)

  var st: int -> str
  var turns: int -> int
  // turns when the agent was last stopped: a stopped agent must not gain one
  var atStop: int -> int

  action init = all {
    st' = Map(1 -> "missing", 2 -> "missing"),
    turns' = Map(1 -> 0, 2 -> 0),
    atStop' = Map(1 -> 0, 2 -> 0),
  }

  action spawn(i: int): bool = all {
    st.get(i) == "missing",
    st' = st.set(i, "idle"), turns' = turns.set(i, 1), atStop' = atStop,
  }
  action send(i: int): bool = all {
    st.get(i) == "idle",
    turns' = turns.set(i, turns.get(i) + 1), st' = st, atStop' = atStop,
  }
  action stop(i: int): bool = all {
    st.get(i) != "missing",
    st' = st.set(i, "stopped"), atStop' = atStop.set(i, turns.get(i)), turns' = turns,
  }
  action pickup(i: int): bool = all {
    st.get(i) == "stopped",
    st' = st.set(i, "idle"), turns' = turns.set(i, turns.get(i) + 1), atStop' = atStop,
  }
  action stay: bool = all { st' = st, turns' = turns, atStop' = atStop }

  action step = {
    nondet i = IDS.oneOf()
    any { spawn(i), send(i), stop(i), pickup(i), stay }
  }

  // A stopped agent holds exactly the turns it had at stop; a live one at least its spawn prompt; a missing one none.
  val stoppedFrozen = IDS.forall(i => st.get(i) == "stopped" implies turns.get(i) == atStop.get(i))
  val liveHasPrompt = IDS.forall(i => st.get(i) != "missing" implies turns.get(i) >= 1)
  val missingEmpty = IDS.forall(i => st.get(i) == "missing" implies turns.get(i) == 0)
  val inv = stoppedFrozen and liveHasPrompt and missingEmpty
}
