---------------------------- MODULE CircuitBreaker ----------------------------
(***************************************************************************)
(* Design Spec of the Circuit Breaker (ADR-0009, "Circuit breakers for     *)
(* slow dependencies") in breaker.ts. Each Worker is one fiber that calls  *)
(* breaker.protect(operation, call) again and again. Time is in ticks:     *)
(* Cooldown and Timeout stand for BreakerPolicy.cooldownMillis and         *)
(* OUTBOUND_TIMEOUT. See ADR-0012 for the bounds and what the spec leaves  *)
(* out.                                                                    *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS
    Workers,      \* the fibers that call protect at the same time
    Threshold,    \* BreakerPolicy.threshold
    Cooldown,     \* BreakerPolicy.cooldownMillis, in ticks
    Timeout,      \* OUTBOUND_TIMEOUT, in ticks
    MaxTime,      \* the bound of the clock
    AtomicAdmit,  \* TRUE: protect reads and writes the Ref in one Ref.modify
    Bounded       \* TRUE: protect applies withOutboundTimeout to each call

ASSUME
    /\ Threshold \in Nat \ {0}
    /\ Cooldown \in Nat
    /\ Timeout \in Nat \ {0}
    /\ MaxTime \in Nat
    /\ AtomicAdmit \in BOOLEAN
    /\ Bounded \in BOOLEAN

VARIABLES
    mode,        \* the tag of the BreakerState in the Ref
    failures,    \* Closed.failures (0 in the other states)
    until,       \* Open.until
    now,         \* Clock.currentTimeMillis
    worker,      \* what each fiber does: no call, a racy read, or a ticket
    start,       \* when the call of each fiber was admitted
    seen,        \* the state that a racy admit read (AtomicAdmit = FALSE)
    period,      \* ghost: the number of the Closed period
    admittedIn,  \* ghost: the Closed period in which each call was admitted
    lateResult   \* ghost: a call of an old Closed period settled in a new one

vars == <<mode, failures, until, now, worker, start, seen, period,
          admittedIn, lateResult>>

Modes == {"closed", "open", "half-open"}

(* outcomeOf(exit) in breaker.ts. A refusal (status 400 to 499) is an *)
(* answer of the dependency, so the breaker treats it as a success.    *)
Outcomes == {"success", "refusal", "fault", "interrupted"}

Answered == {"success", "refusal"}

Busy == {"call", "probe"}

Snapshot == [mode |-> mode, failures |-> failures, until |-> until]

Init ==
    /\ mode = "closed"
    /\ failures = 0
    /\ until = 0
    /\ now = 0
    /\ worker = [w \in Workers |-> "idle"]
    /\ start = [w \in Workers |-> 0]
    /\ seen = [w \in Workers |-> Snapshot]
    /\ period = 1
    /\ admittedIn = [w \in Workers |-> 1]
    /\ lateResult = FALSE

(* admit(state, now) in breaker.ts: the ticket and the next state. *)
Admission(s) ==
    IF s.mode = "closed"
    THEN [ticket |-> "call", mode |-> "closed",
          failures |-> s.failures, until |-> s.until]
    ELSE IF s.mode = "open" /\ now >= s.until
    THEN [ticket |-> "probe", mode |-> "half-open",
          failures |-> 0, until |-> s.until]
    ELSE [ticket |-> "idle", mode |-> s.mode,
          failures |-> s.failures, until |-> s.until]

(* Write the decision to the Ref, and give the ticket to fiber w. A *)
(* rejected call (CircuitOpen) changes no variable but worker[w].   *)
Decide(w, d) ==
    /\ mode' = d.mode
    /\ failures' = d.failures
    /\ until' = d.until
    /\ worker' = [worker EXCEPT ![w] = d.ticket]
    /\ start' = [start EXCEPT ![w] = now]
    /\ admittedIn' = [admittedIn EXCEPT ![w] = period]

(* protect: Clock.currentTimeMillis, then Ref.modify(state, admit). *)
Admit(w) ==
    /\ AtomicAdmit
    /\ worker[w] = "idle"
    /\ Admission(Snapshot).ticket \in Busy
    /\ Decide(w, Admission(Snapshot))
    /\ UNCHANGED <<now, seen, period, lateResult>>

(* Broken: protect reads the Ref (Ref.get) ... *)
ReadState(w) ==
    /\ ~AtomicAdmit
    /\ worker[w] = "idle"
    /\ worker' = [worker EXCEPT ![w] = "reading"]
    /\ seen' = [seen EXCEPT ![w] = Snapshot]
    /\ UNCHANGED <<mode, failures, until, now, start, period, admittedIn,
                   lateResult>>

(* ... and later writes admit(seen) back (Ref.set). *)
WriteState(w) ==
    /\ worker[w] = "reading"
    /\ Decide(w, Admission(seen[w]))
    /\ UNCHANGED <<now, seen, period, lateResult>>

(* settle(state, "probe", outcome, now, policy): settleProbe. *)
SettleProbe(o) ==
    CASE o \in Answered ->
            /\ mode' = "closed" /\ failures' = 0 /\ until' = until
            /\ period' = period + 1
      [] o = "fault" ->
            /\ mode' = "open" /\ failures' = 0 /\ until' = now + Cooldown
            /\ period' = period
      [] o = "interrupted" ->
            /\ mode' = "open" /\ failures' = 0 /\ until' = now
            /\ period' = period

(* settle(state, "call", outcome, now, policy): settleCall. A late *)
(* result while Open or Half-open changes nothing.                 *)
SettleCall(o) ==
    /\ period' = period
    /\ IF mode # "closed" \/ o = "interrupted"
       THEN UNCHANGED <<mode, failures, until>>
       ELSE IF o \in Answered
       THEN /\ failures' = 0 /\ UNCHANGED <<mode, until>>
       ELSE IF failures + 1 >= Threshold
       THEN /\ mode' = "open" /\ failures' = 0 /\ until' = now + Cooldown
       ELSE /\ failures' = failures + 1 /\ UNCHANGED <<mode, until>>

(* The call ends: Effect.onExit runs release(ticket, outcomeOf(exit)). *)
(* A timeout of withOutboundTimeout is OutcomeUnknown: a "fault".     *)
Finish(w, o) ==
    /\ worker[w] \in Busy
    /\ IF worker[w] = "probe" THEN SettleProbe(o) ELSE SettleCall(o)
    /\ lateResult' = (lateResult \/
                      (worker[w] = "call" /\ mode = "closed"
                         /\ admittedIn[w] < period))
    /\ worker' = [worker EXCEPT ![w] = "idle"]
    /\ UNCHANGED <<now, start, seen, admittedIn>>

(* The clock moves. withOutboundTimeout ends each call at Timeout. *)
Tick ==
    /\ now < MaxTime
    /\ Bounded => \A w \in Workers :
                    worker[w] \in Busy => now + 1 - start[w] <= Timeout
    /\ now' = now + 1
    /\ UNCHANGED <<mode, failures, until, worker, start, seen, period,
                   admittedIn, lateResult>>

Next ==
    \/ Tick
    \/ \E w \in Workers :
          \/ Admit(w)
          \/ ReadState(w)
          \/ WriteState(w)
          \/ \E o \in Outcomes : Finish(w, o)

(* Each call ends: the dependency answers, or the timeout or an *)
(* interrupt stops it. People get no fairness.                  *)
Fairness == \A w \in Workers : WF_vars(\E o \in Outcomes : Finish(w, o))

Spec == Init /\ [][Next]_vars /\ Fairness

-----------------------------------------------------------------------------

TypeOK ==
    /\ mode \in Modes
    /\ failures \in Nat
    /\ until \in Nat
    /\ now \in 0..MaxTime
    /\ worker \in [Workers -> {"idle", "reading", "call", "probe"}]
    /\ start \in [Workers -> 0..MaxTime]
    /\ period \in Nat \ {0}
    /\ admittedIn \in [Workers -> Nat \ {0}]
    /\ lateResult \in BOOLEAN

(* Not more than one Probe Call is in flight. *)
AtMostOneProbe == Cardinality({w \in Workers : worker[w] = "probe"}) <= 1

(* Half-open exists only while its Probe Call is in flight. *)
HalfOpenHasProbe == mode = "half-open" => \E w \in Workers : worker[w] = "probe"

(* The breaker opens at the threshold, so a Closed count stays below it. *)
CountBelowThreshold == mode = "closed" => failures < Threshold

(* A late result of a call that started in an earlier Closed period never *)
(* reaches the count of a new Closed period (cooldown > OUTBOUND_TIMEOUT). *)
NoLateResultInNewPeriod == ~lateResult

(* The Probe Call always ends, so the breaker never stays Half-open. *)
HalfOpenEnds == (mode = "half-open") ~> (mode # "half-open")

=============================================================================
