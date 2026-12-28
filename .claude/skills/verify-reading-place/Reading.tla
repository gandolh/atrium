------------------------------ MODULE Reading ------------------------------
(***************************************************************************)
(* One book is read on two devices. Each keeps the reader's place in the   *)
(* browser and sends it to the server when it can. A write can be lost on  *)
(* its way, or stored while its answer is lost, and one device can lose    *)
(* its network. Home's list of books brings the server's place back.       *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS
  MaxPlaces,       \* how many places are read after the one the book starts at
  MaxFailures,     \* how many writes fail
  GoesOffline,     \* the device that loses its network once, 0 for none
  ListsInPlay,     \* TRUE: Home's list of books is in the model
  SlowNetwork,     \* TRUE: a device turns a page while a write of its own is still on its way
  OthersWait,      \* TRUE: while a write of one device is on its way, or its answer is, nobody turns a page on the
                   \* other one. The server takes a write without a time as read when it arrives
  Lists,           \* which list of books refreshOfflineSnapshots is given:
                   \*   "kept too"            also the one Home kept in memory
                   \*   "fresh"               only one that has just come from the server
                   \*   "fresh, corrected"    the same, and when a write is answered a list that is on its way is
                   \*                         dropped and the one that is kept takes the answer's place (the code today)
  Places,          \* which place of a list that has come refreshOfflineSnapshots writes, once the copies' details are
                   \* written:
                   \*   "as handed over"     the one the list came with
                   \*   "as kept by then"    the one that is in the kept list when it gets to the places
                   \*   "kept and the same"  that one too, but none when an answer or another list has put another row
                   \*                        there for the book since (the code today)
  ListSkipsUnsent, \* TRUE: the list leaves a place that is still to be sent (the code today)
  Marks,           \* what markLocalProgressSynced marks as sent:
                   \*   "its own page"       the record, if it still holds the page that was sent (the code today)
                   \*   "whatever is there"  the record, whatever it holds by now
  Answers,         \* which answers for one page turn markLocalProgressSynced takes the server's place from:
                   \*   "each"       every one, also when the same page was sent twice
                   \*   "the first"  only the one that finds the record still to be sent (the code today)
  Flush,           \* when flush sends a page turn:
                   \*   "at once"  without waiting for the write before it (the code today)
                   \*   "waits"    one write of a device at a time, and the page that waited goes after it
  Calls,           \* what sets off flushPendingProgress, which sends the place that is still to be sent:
                   \*   "any time"    Home does it whenever it can. That covers whatever sets it off, and is enough
                   \*                 for the first three rules
                   \*   "dropped"     Home that is drawn, and the network that is back while it is. One run at a
                   \*                 time: a call that comes while one is under way does nothing
                   \*   "remembered"  the same, but that call sets one more run off after it (the code today)
  Server           \* what the progress route knows about a write:
                   \*   "arrival"           one without a time was read when it arrives, whoever sent it
                   \*   "knows the device"  it also keeps which device sent the place it holds. That page turn of the
                   \*                       device, or an earlier one, changes nothing, and a later one replaces it
                   \*                       (the code today: a browser counts its page turns, and a write carries
                   \*                       the browser's id and the count)

Devices == 1..2
NoList == [stage |-> "none", place |-> 0]

(* The places are numbered in the order they were read, 0 for the start. Place p was read at time 2p. A write *)
(* without a time is stamped when it arrives: after the last reading so far and before the next one.         *)
TimeOf(p) == 2 * p
Max(a, b) == IF a > b THEN a ELSE b

VARIABLES
  read,      \* the place that was read last. Each reading has the next number
  failures,  \* writes that failed so far
  srv,       \* the row of reading_progress: the place, its time (updated_at) and, if the server keeps it, the device
  reached,   \* the places that got as far as the server, stored or not
  net,       \* [device -> it has a network]
  wasOff,    \* a device lost its network already
  where,     \* [device -> "home" or "book"]
  rec,       \* [device -> the record in the browser: the place, the page turn it is from (updatedAt, 0 when the place
             \*  came from the server) and whether it is marked as sent (updatedAt <= syncedAt)]
  list,      \* [device -> the book's place in the list that Home keeps in memory]
  asked,     \* [device -> the list on its way back: "none", or "back" with the place the server gave]
  handing,   \* [device -> the list that refreshOfflineSnapshots was given and whose places aren't written yet: "none",
             \*  or "handed", with the place it came with where that is what is written]
  way,       \* [device -> its writes on their way: the place, whether its time goes along (readAt), "going" or
             \*  "back", and the place in the answer]
  queued,    \* [device -> a page waits for the write before it]
  run,       \* [device -> the run of flushPendingProgress: "none", "called", or "trying" once it has sent the place or
             \*  was refused, and whether one more goes after it. Always "none" with Calls = "any time"]
  own,       \* [device -> the last place that was read on it, 0 for none]
  had        \* [device -> its record has held the place that was read last: it was read here, or taken from the server]

vars == <<read, failures, srv, reached, net, wasOff, where, rec, list, asked, handing, way, queued, run, own, had>>

Init ==
  /\ read = 0
  /\ failures = 0
  /\ srv = [place |-> 0, at |-> 0, by |-> 0]
  /\ reached = {}
  /\ net = [d \in Devices |-> TRUE]
  /\ wasOff = FALSE
  /\ where = [d \in Devices |-> "home"]
  /\ rec = [d \in Devices |-> [place |-> 0, turn |-> 0, sent |-> TRUE]]
  /\ list = [d \in Devices |-> 0]
  /\ asked = [d \in Devices |-> NoList]
  /\ handing = [d \in Devices |-> NoList]
  /\ way = [d \in Devices |-> {}]
  /\ queued = [d \in Devices |-> FALSE]
  /\ run = [d \in Devices |-> [stage |-> "none", again |-> FALSE]]
  /\ own = [d \in Devices |-> 0]
  /\ had = [d \in Devices |-> TRUE]

Write(p, timed) == [place |-> p, timed |-> timed, stage |-> "going", got |-> 0]

IsBusy(d) == way[d] # {} \/ queued[d]

(* oneAtATime in use-progress-sync.ts: a run is asked for, and a run is over. *)
Called(r) ==
  IF Calls = "any time" THEN r
  ELSE IF r.stage = "none" THEN [r EXCEPT !.stage = "called"]
  ELSE [r EXCEPT !.again = Calls = "remembered"]
Ended(r) == [stage |-> IF r.again THEN "called" ELSE "none", again |-> FALSE]

(* useHydrateBook. A book whose file is here opens at the server's place or at its own, and writes neither. *)
Open(d) ==
  /\ where[d] = "home"
  /\ where' = [where EXCEPT ![d] = "book"]
  /\ UNCHANGED <<read, failures, srv, reached, net, wasOff, rec, list, asked, handing, way, queued, run, own, had>>

(* refreshOfflineSnapshots, for the place of the one book. *)
Refreshed(r, p) ==
  IF (ListSkipsUnsent /\ ~r.sent) \/ p = r.place THEN r ELSE [place |-> p, turn |-> 0, sent |-> TRUE]

(* Back to Home. useLibraryList draws the list it kept and hands it to refreshOfflineSnapshots, and *)
(* useReconnectProgressSync sends what is still to be sent.                                        *)
Home(d) ==
  /\ where[d] = "book"
  /\ where' = [where EXCEPT ![d] = "home"]
  /\ rec' = [rec EXCEPT ![d] = IF ListsInPlay /\ Lists = "kept too" THEN Refreshed(@, list[d]) ELSE @]
  /\ had' = [had EXCEPT ![d] = @ \/ rec'[d].place = read]
  /\ run' = [run EXCEPT ![d] = Called(@)]
  /\ UNCHANGED <<read, failures, srv, reached, net, wasOff, list, asked, handing, way, queued, own>>

(* A page turn, and flush in use-progress-sync.ts: putLocalProgress, then updateProgress without a time. *)
(* Without a network the write fails at once and the place stays to be sent.                           *)
Read(d) ==
  LET n == read + 1
      goes == net[d] /\ (Flush = "at once" \/ way[d] = {}) IN
  /\ where[d] = "book"
  /\ read < MaxPlaces
  /\ Cardinality(way[d]) < 2
  /\ SlowNetwork \/ ~IsBusy(d)
  /\ OthersWait => \A e \in Devices \ {d} : ~IsBusy(e)
  /\ read' = n
  /\ rec' = [rec EXCEPT ![d] = [place |-> n, turn |-> n, sent |-> FALSE]]
  /\ own' = [own EXCEPT ![d] = n]
  /\ had' = [e \in Devices |-> e = d]
  /\ way' = [way EXCEPT ![d] = IF goes THEN @ \cup {Write(n, FALSE)} ELSE @]
  /\ queued' = [queued EXCEPT ![d] = net[d] /\ ~goes]
  /\ UNCHANGED <<failures, srv, reached, net, wasOff, where, list, asked, handing, run>>

(* Flush = "waits": the page that waited goes once the write before it is done, as read now. *)
SendWaiting(d) ==
  /\ queued[d]
  /\ way[d] = {}
  /\ ~rec[d].sent
  /\ way' = [way EXCEPT ![d] = {Write(rec[d].place, FALSE)}]
  /\ queued' = [queued EXCEPT ![d] = FALSE]
  /\ UNCHANGED <<read, failures, srv, reached, net, wasOff, where, rec, list, asked, handing, run, own, had>>

(* sendPendingPlace, from flushPendingProgress when Home has its list, or when the book opens: the place that *)
(* is still to be sent goes with the time it was read.                                                      *)
SendPending(d) ==
  /\ IF Calls = "any time" THEN where[d] = "home" ELSE run[d].stage = "called"
  /\ net[d]
  /\ ~rec[d].sent
  /\ Cardinality(way[d]) < 2
  /\ Flush = "waits" => way[d] = {}
  /\ ~\E w \in way[d] : w.timed /\ w.stage = "going" /\ w.place = rec[d].place
  /\ way' = [way EXCEPT ![d] = @ \cup {Write(rec[d].place, TRUE)}]
  /\ queued' = [queued EXCEPT ![d] = FALSE]
  /\ run' = [run EXCEPT ![d].stage = IF Calls = "any time" THEN @ ELSE "trying"]
  /\ UNCHANGED <<read, failures, srv, reached, net, wasOff, where, rec, list, asked, handing, own, had>>

(* The same without a network. The write is refused, and the run doesn't know it yet: the network may be back by *)
(* the time it does.                                                                                           *)
RefusePending(d) ==
  /\ run[d].stage = "called"
  /\ ~net[d]
  /\ ~rec[d].sent
  /\ run' = [run EXCEPT ![d].stage = "trying"]
  /\ UNCHANGED <<read, failures, srv, reached, net, wasOff, where, rec, list, asked, handing, way, queued, own, had>>

(* The run found nothing that is still to be sent, or its write was answered, refused or lost. *)
EndRun(d) ==
  /\ \/ run[d].stage = "called" /\ rec[d].sent
     \/ run[d].stage = "trying" /\ ~\E w \in way[d] : w.timed
  /\ run' = [run EXCEPT ![d] = Ended(@)]
  /\ UNCHANGED <<read, failures, srv, reached, net, wasOff, where, rec, list, asked, handing, way, queued, own, had>>

(* PATCH /library/:id/progress and upsertProfileProgress, one statement. *)
Stored(d, w) ==
  LET now == 2 * read + 1
      time == TimeOf(w.place)
      isSameDevice == Server = "knows the device" /\ srv.by = d
      by == IF Server = "knows the device" THEN d ELSE 0 IN
  IF isSameDevice /\ w.place <= srv.place THEN srv
  ELSE IF isSameDevice THEN [place |-> w.place, at |-> IF w.timed THEN Max(srv.at, time) ELSE now, by |-> by]
  ELSE IF ~w.timed THEN [place |-> w.place, at |-> now, by |-> by]
  ELSE IF srv.at <= time THEN [place |-> w.place, at |-> time, by |-> by]
  ELSE srv

ArriveWrite(d, w) ==
  /\ w \in way[d]
  /\ w.stage = "going"
  /\ srv' = Stored(d, w)
  /\ reached' = reached \cup {w.place}
  /\ way' = [way EXCEPT ![d] = (@ \ {w}) \cup {[w EXCEPT !.stage = "back", !.got = srv'.place]}]
  /\ UNCHANGED <<read, failures, net, wasOff, where, rec, list, asked, handing, queued, run, own, had>>

(* The kept list gets a row for the book. One that says the same is the row it had, and with another one there is *)
(* nothing left to write from the list that is handed over, also when an earlier place comes back.               *)
AfterNewRow(h, before, p) == IF Places = "kept and the same" /\ p # before THEN NoList ELSE h

(* The answer is here: takeIntoLists, then markLocalProgressSynced with the place the server has. *)
AnswerWrite(d, w) ==
  LET isItsPage == rec[d].turn = w.place
      corrects == ListsInPlay /\ Lists = "fresh, corrected" IN
  /\ w \in way[d]
  /\ w.stage = "back"
  /\ rec' = [rec EXCEPT ![d] =
       IF isItsPage /\ (Answers = "each" \/ ~@.sent) THEN [@ EXCEPT !.place = w.got, !.sent = TRUE]
       ELSE IF Marks = "whatever is there" THEN [@ EXCEPT !.sent = TRUE]
       ELSE @]
  /\ had' = [had EXCEPT ![d] = @ \/ rec'[d].place = read]
  /\ way' = [way EXCEPT ![d] = @ \ {w}]
  /\ asked' = [asked EXCEPT ![d] = IF corrects THEN NoList ELSE @]
  /\ list' = [list EXCEPT ![d] = IF corrects THEN w.got ELSE @]
  /\ handing' = [handing EXCEPT ![d] = IF corrects THEN AfterNewRow(@, list[d], w.got) ELSE @]
  /\ UNCHANGED <<read, failures, srv, reached, net, wasOff, where, queued, run, own>>

(* The write never arrives, or its answer never does. The place stays as it is in the browser. *)
LoseWrite(d, w) ==
  /\ w \in way[d]
  /\ failures < MaxFailures
  /\ failures' = failures + 1
  /\ way' = [way EXCEPT ![d] = @ \ {w}]
  /\ UNCHANGED <<read, srv, reached, net, wasOff, where, rec, list, asked, handing, queued, run, own, had>>

(* useLibrary and GET /library: the list is asked for when Home is drawn, again when one was dropped while it *)
(* is drawn, and by the reader too. The server answers with the place it has then. A list that only the     *)
(* reader would get is left out where nothing reads the list that is kept.                                  *)
AskList(d) ==
  /\ ListsInPlay
  /\ where[d] = "home" \/ Lists = "kept too"
  /\ net[d]
  /\ asked[d].stage = "none"
  /\ asked' = [asked EXCEPT ![d] = [stage |-> "back", place |-> srv.place]]
  /\ UNCHANGED <<read, failures, srv, reached, net, wasOff, where, rec, list, handing, way, queued, run, own, had>>

(* The list is here, and is the one that is kept. Home hands it to refreshOfflineSnapshots, which writes the   *)
(* copies' details first. With the book open it is only kept. One that comes while the places of another are     *)
(* still to be written waits here: in the code its places are written after them as well.                       *)
TakeList(d) ==
  LET p == asked[d].place
      isAtHome == where[d] = "home" IN
  /\ asked[d].stage = "back"
  /\ isAtHome => handing[d].stage = "none"
  /\ asked' = [asked EXCEPT ![d] = NoList]
  /\ list' = [list EXCEPT ![d] = IF Lists = "fresh" THEN @ ELSE p]
  /\ handing' = [handing EXCEPT ![d] =
       IF ~isAtHome THEN AfterNewRow(@, list[d], p)
       ELSE [stage |-> "handed", place |-> IF Places = "as handed over" THEN p ELSE 0]]
  /\ UNCHANGED <<read, failures, srv, reached, net, wasOff, where, rec, way, queued, run, own, had>>

(* The second transaction of refreshOfflineSnapshots: the details are written, and the places are next. The     *)
(* reader may be anywhere by now, and an answer may have been taken in between.                                 *)
WritePlaces(d) ==
  /\ handing[d].stage = "handed"
  /\ handing' = [handing EXCEPT ![d] = NoList]
  /\ rec' = [rec EXCEPT ![d] = Refreshed(@, IF Places = "as handed over" THEN handing[d].place ELSE list[d])]
  /\ had' = [had EXCEPT ![d] = @ \/ rec'[d].place = read]
  /\ UNCHANGED <<read, failures, srv, reached, net, wasOff, where, list, asked, way, queued, run, own>>

(* The network is gone. What had left the device has arrived by now or never does, and no answer comes. *)
LoseNetwork(d) ==
  /\ d = GoesOffline
  /\ ~wasOff
  /\ wasOff' = TRUE
  /\ net' = [net EXCEPT ![d] = FALSE]
  /\ way' = [way EXCEPT ![d] = {}]
  /\ asked' = [asked EXCEPT ![d] = NoList]
  /\ queued' = [queued EXCEPT ![d] = FALSE]
  /\ UNCHANGED <<read, failures, srv, reached, where, rec, list, handing, run, own, had>>

(* The browser says so with `online`, and Home listens. *)
NetworkIsBack(d) ==
  /\ ~net[d]
  /\ net' = [net EXCEPT ![d] = TRUE]
  /\ run' = [run EXCEPT ![d] = IF where[d] = "home" THEN Called(@) ELSE @]
  /\ UNCHANGED <<read, failures, srv, reached, wasOff, where, rec, list, asked, handing, way, queued, own, had>>

Next == \E d \in Devices :
  \/ Open(d)
  \/ Home(d)
  \/ Read(d)
  \/ SendWaiting(d)
  \/ SendPending(d)
  \/ RefusePending(d)
  \/ EndRun(d)
  \/ AskList(d)
  \/ TakeList(d)
  \/ WritePlaces(d)
  \/ LoseNetwork(d)
  \/ NetworkIsBack(d)
  \/ \E w \in way[d] : ArriveWrite(d, w) \/ AnswerWrite(d, w) \/ LoseWrite(d, w)

Spec == Init /\ [][Next]_vars

(* --------------------------------- rules --------------------------------- *)

(* The place you read last wins, on the server and on every device that has been online since. Once it got as *)
(* far as the server, the server has it. A device whose record has held it still holds it.                   *)
LastReadWins ==
  /\ read \in reached => srv.place = read
  /\ \A d \in Devices : had[d] => rec[d].place = read

(* A place that was never sent is not replaced by one from the server that was read earlier. *)
UnsentIsKept == \A d \in Devices : own[d] # 0 /\ own[d] \notin reached => rec[d].place >= own[d]

(* A record that is marked as sent holds what was sent. *)
SentHoldsWhatWasSent == \A d \in Devices : rec[d].sent => rec[d].place = 0 \/ rec[d].place \in reached

(* Home with a network leaves no place unsent: once nothing is on its way and no run is left, there is none. *)
(* Not with Calls = "any time", where nothing says when Home sends.                                         *)
HomeSendsWhatIsUnsent ==
  \A d \in Devices :
    where[d] = "home" /\ net[d] /\ way[d] = {} /\ run[d].stage = "none" => rec[d].sent
=============================================================================
