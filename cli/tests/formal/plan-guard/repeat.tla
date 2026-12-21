---- MODULE repeat ----
\* TLA-ts, pass variant: the repeat rule holds, so Inv (phaseDone => the current set was judged) holds.
\* Hand model of the repeat rule in cli/src/plan/guard.ts (checkBlock repeatRefusal,
\* guard.ts:630-647) and phaseDone (trailer.ts:24-30). Coverage: hand model, exhaustive
\* over hashes {0,1,2}, at most 5 proof sets and 4 approvable v lines, one phase, one branch.
\* ps: proof-set hashes in seq order; vs: approvable v lines as <<hash, judged seq>>.
EXTENDS Naturals, Sequences
VARIABLES ps, vs
GUARD == TRUE
Hashes == {0, 1, 2}
Last(s) == s[Len(s)]
Done == Len(vs) > 0 /\ Last(vs)[1] = Last(ps)
Refused(h) == GUARD /\ Len(vs) > 0 /\ Last(vs)[1] = h /\ \E i \in 1..Len(ps) : ps[i] = h
Init == ps = <<0>> /\ vs = <<>>
Amend == \E h \in Hashes : Len(ps) < 5 /\ Last(ps) # h /\ ~Refused(h) /\ ps' = Append(ps, h) /\ UNCHANGED vs
Judge == Len(vs) < 4 /\ vs' = Append(vs, <<Last(ps), Len(ps)>>) /\ UNCHANGED ps
Next == Amend \/ Judge \/ UNCHANGED <<ps, vs>>
Inv == Done => Last(vs)[2] = Len(ps)
====
