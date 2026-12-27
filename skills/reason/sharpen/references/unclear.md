# Unclear Requirement
For a requirement that two people could build differently, or two requirements that may not hold together. Turn the doubt into evidence, then into one round of plain questions. A requirement that is already clear skips this file.

Everything here lives in the scratchpad: no prototype, model or package goes into the project.

1. **List the doubts.** One line each: the words in question and the two results they could give. Look up what the repository can answer. Both readings give the same result → drop the doubt.
2. **Make each doubt visible.**
   - Something you can look at (layout, wording, timing, output) → the smallest prototype that shows both readings side by side.
   - Order, states, retries, who may do what when → a small TLA+ model: each "may" is an action, each "never" or "always" an invariant. Keep it to a handful of states. In its own scratchpad folder run `npm init -y`, `npm install tla@0.0.23`, then `npx tla <name>.tla` beside `<name>.cfg`. Exit 12 prints the steps that break an invariant. Exit 11 means nothing can happen next: the requirements block each other, which is a conflict too, or the story is over and the model needs a step that changes nothing. Exit 0 means no conflict in the model. Any other code is a mistake in the model.
   - Neither fits → write the two results out as an example with real values.
3. **Check the model before you trust it.** Read the trace against the owner's own words: every step must be one a requirement allows; one you invented is a mistake in the model, not a conflict. On exit 0, check that the state you worried about can be reached: make it an invariant that it never happens, and expect exit 12.
4. **Ask once.** One question per conflict, all in one round, in the owner's words and without naming the model. Tell the trace as a story, then give the choices, the recommended one first: "A customer orders, we ship, then they cancel. You said they can cancel at any time, and that we never refund shipped goods. Which one gives way?"
5. **Write the answers into the Goal** as requirements. A conflict is a question for the owner, never a fact: until it is answered, do not build the part it touches.
