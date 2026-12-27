---- MODULE sample_broken ----
\* The planted contradiction: R1 "a customer may cancel at any time" against R2 "no refund once shipped".
\* NoRefundAfterShipping must fail, with the trace placed, shipped, cancelled.
VARIABLES order, sent
vars == <<order, sent>>

Init == order = "placed" /\ sent = FALSE

Ship == order = "placed" /\ sent' = TRUE /\ order' = "shipped"
\* R1: a customer may cancel an order.
Cancel == order \in {"placed", "shipped"} /\ order' = "cancelled" /\ UNCHANGED sent
Done == order \in {"shipped", "cancelled"} /\ UNCHANGED vars

Next == Ship \/ Cancel \/ Done
Spec == Init /\ [][Next]_vars

\* R2: we never refund goods that already left the warehouse, and a cancelled order is refunded.
NoRefundAfterShipping == ~(sent /\ order = "cancelled")
====
