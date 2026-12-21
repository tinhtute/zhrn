// Quint, broken variant: send is accepted while the agent is stopped, so a stopped
// session gains a turn without a pickup. `inv` (stoppedFrozen) must fail.
// @base mock.qnt
// @mutate ["    st.get(i) == \"idle\",\n    turns' = turns.set(i, turns.get(i) + 1)", "    st.get(i) != \"missing\",\n    turns' = turns.set(i, turns.get(i) + 1)"]
