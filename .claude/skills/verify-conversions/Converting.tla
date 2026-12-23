----------------------------- MODULE Converting -----------------------------
(***************************************************************************)
(* A book is converted in the background while requests come in: Convert,  *)
(* Cancel, Delete, from any tab. The server can stop at any moment, and a  *)
(* write of the status can fail.                                           *)
(*                                                                         *)
(* Every statement waits in one line, because the pool holds one           *)
(* connection. A function that goes from one statement to the next with    *)
(* nothing to wait for in between joins the line again at once.            *)
(***************************************************************************)
EXTENDS Naturals, Sequences, FiniteSets

CONSTANTS
  Books,        \* the books that can be converted
  MaxRequests,  \* how many requests come in, the first Convert included
  MaxStops,     \* how often the server is killed and started again
  MaxFailures,  \* how many writes of a status fail (SQLITE_BUSY)
  Kinds,        \* the requests that come in: "convert", "cancel", "delete" (the code today), and "convert again",
                \* the ?force=1 that deleted the converted book first
  LateCancel,   \* a Cancel after finishJob's last look at job.cancelled:
                \*   "answers"      it is answered at once
                \*   "looks again"  the same, and finishJob looks once more after the rename
                \*   "waits"        it waits for the end of the job and deletes what came out (the code today)
  ReadsCopy,    \* when deleteBookWithArtifacts reads the converted book:
                \*   "first"  before it stops the job
                \*   "last"   after the job can no longer add one (the code today)
  LooksTwice,   \* TRUE: startConvert looks into the jobs map again after it claimed the slot (the code today). FALSE: once
  Together,     \* TRUE: a converted book's row and its "ready" are written in one transaction, and so are its
                \* deletion and "none" (the code today). FALSE: one after the other
  Marks,        \* TRUE: an empty file marks a converted book's file until its row is in (the code today). FALSE: none
  RowFirst      \* TRUE: Cancel marks the converted book's file, deletes the row, then the file (needs Together; the
                \* code today). FALSE: the file first

ASSUME RowFirst => Together

Requests == 1..MaxRequests
Jobs == 1..MaxRequests
NoRequest == [kind |-> "none", book |-> CHOOSE b \in Books : TRUE, at |-> "done", job |-> 0, copy |-> 0, todo |-> {}]
NoJob == [book |-> CHOOSE b \in Books : TRUE, at |-> "not started", cancelled |-> FALSE, finishing |-> FALSE,
          write |-> "none"]

VARIABLES
  req,       \* [Requests -> what came in, and where it is]
  job,       \* [Jobs -> one run of finishJob: "converting", then its steps, then "done"]
  line,      \* the statements that wait for the connection: <<"req" or "job", number>>
  asked,     \* requests so far
  begun,     \* conversions so far
  stops,
  failures,
  active,    \* the jobs map: [Books -> the job that is in it, 0 for none]
  parked,    \* pendingStatusWrites: [Books -> "nothing", or the status that waits to be written]
  book,      \* [Books -> TRUE while its row is there]
  status,    \* [Books -> convert_status: "none", "running", "ready" or "failed"]
  copy,      \* [Books -> the converted book's row, named by its job, 0 for none]
  temp,      \* [Books -> TRUE while <source>.converting.<format> is on the disk]
  file,      \* [Jobs -> TRUE while <converted>.<format> is on the disk]
  mark,      \* [Jobs -> TRUE while its marker is on the disk]
  told       \* the jobs whose Cancel was answered with "cancelled"

vars == <<req, job, line, asked, begun, stops, failures, active, parked, book, status, copy, temp, file, mark, told>>
rows == <<book, status, copy>>
disk == <<temp, file, mark>>
counts == <<asked, begun, stops, failures>>

Init ==
  /\ req = [r \in Requests |-> NoRequest]
  /\ job = [j \in Jobs |-> NoJob]
  /\ line = <<>>
  /\ asked = 0 /\ begun = 0 /\ stops = 0 /\ failures = 0
  /\ active = [b \in Books |-> 0]
  /\ parked = [b \in Books |-> "nothing"]
  /\ book = [b \in Books |-> TRUE]
  /\ status = [b \in Books |-> "none"]
  /\ copy = [b \in Books |-> 0]
  /\ temp = [b \in Books |-> FALSE]
  /\ file = [j \in Jobs |-> FALSE]
  /\ mark = [j \in Jobs |-> FALSE]
  /\ told = {}

(* The places that are a statement in the database. *)
Statements == {"get book", "flush", "get copy to replace", "delete copy to replace", "get copy", "claim", "give back", "reset",
               "delete copy", "reset after delete", "delete book", "insert", "write status"}
Turn(who, at) == line # <<>> /\ Head(line) = who /\ (IF who[1] = "req" THEN req[who[2]].at ELSE job[who[2]].at) = at
Waits(at) == at \in Statements
Next1(who, at) == IF Waits(at) THEN Append(Tail(line), who) ELSE Tail(line)  \* after a statement
Joins(who, at) == IF Waits(at) THEN Append(line, who) ELSE line              \* after anything else

(* ------------------------------ a request ------------------------------- *)

(* library/routes.ts: POST and DELETE /library/:id/convert, DELETE /library/:id. *)
Request(kind, b) ==
  LET r == asked + 1 IN
  /\ r <= MaxRequests
  /\ kind \in Kinds
  /\ asked' = r
  /\ req' = [req EXCEPT ![r] = [NoRequest EXCEPT !.kind = kind, !.book = b, !.at = "get book"]]
  /\ line' = Append(line, <<"req", r>>)
  /\ UNCHANGED <<job, begun, stops, failures, active, parked, rows, disk, told>>

(* convert.service.ts, flushPendingStatusWrites: the kept writes of the books without a job. *)
Kept(among) == {b \in among : parked[b] # "nothing" /\ active[b] = 0}
StartConvert(q) == IF Kept(Books) # {} THEN [q EXCEPT !.at = "flush", !.todo = Kept(Books)] ELSE [q EXCEPT !.at = "get copy"]

(* service.ts, cancelOrDeleteConversion and deleteBookWithArtifacts, from isConverting on, and cancelConvert: *)
(* a job that is finishing is waited for, any other is stopped.                                               *)
StopJob(q) ==
  LET j == active[q.book] IN
  IF j = 0 THEN [q EXCEPT !.at = IF q.kind = "delete" /\ ReadsCopy = "first" THEN "delete book" ELSE "get copy"]
  ELSE IF LateCancel = "waits" /\ job[j].finishing THEN [q EXCEPT !.at = "wait", !.job = j]
  ELSE [q EXCEPT !.at = "reset", !.job = j]

(* cancelConvert: job.cancelled = true and handle.cancel(), in the same turn as isConverting. *)
Stopped(q) == IF q.at = "reset" THEN [job EXCEPT ![q.job].cancelled = TRUE] ELSE job

(* library-store.ts, getBook, then each route goes its way. *)
GetBook(r) ==
  LET q == req[r]
      next == IF ~book[q.book] THEN [q EXCEPT !.at = "done"]
              ELSE IF q.kind = "convert" THEN StartConvert(q)
              ELSE IF q.kind = "convert again" THEN [q EXCEPT !.at = "get copy to replace"]
              ELSE IF q.kind = "delete" /\ ReadsCopy = "first" THEN [q EXCEPT !.at = "get copy"]
              ELSE StopJob(q) IN
  /\ Turn(<<"req", r>>, "get book")
  /\ req' = [req EXCEPT ![r] = next]
  /\ job' = Stopped(next)
  /\ line' = Next1(<<"req", r>>, next.at)
  /\ UNCHANGED <<counts, active, parked, rows, disk, told>>

(* flushPendingStatusWrites: one kept write. It can fail again, and stays kept. *)
FlushPending(r) ==
  LET q == req[r]
      b == CHOOSE x \in q.todo : TRUE
      left == q.todo \ {b} IN
  /\ Turn(<<"req", r>>, "flush")
  /\ \/ /\ status' = [status EXCEPT ![b] = IF book[b] /\ parked[b] # "nothing" THEN parked[b] ELSE @]
        /\ parked' = [parked EXCEPT ![b] = "nothing"]
        /\ UNCHANGED failures
     \/ /\ failures < MaxFailures
        /\ failures' = failures + 1
        /\ UNCHANGED <<status, parked>>
  /\ LET next == IF Kept(left) # {} THEN [q EXCEPT !.todo = Kept(left)] ELSE [q EXCEPT !.at = "get copy", !.todo = {}] IN
     /\ req' = [req EXCEPT ![r] = next]
     /\ line' = Next1(<<"req", r>>, next.at)
  /\ UNCHANGED <<job, asked, begun, stops, active, book, copy, disk, told>>

(* getConvertedBook, and what each caller does with it. startConvert looks into the jobs map in the same turn. *)
GetConvertedBook(r) ==
  LET q == req[r]
      c == copy[q.book]
      next ==
        IF q.kind \in {"convert", "convert again"}
        THEN [q EXCEPT !.at = IF c # 0 \/ \E b \in Books : active[b] # 0 THEN "done" ELSE "claim"]
        ELSE IF q.kind = "delete"
        THEN IF ReadsCopy = "first" THEN StopJob([q EXCEPT !.copy = c]) ELSE [q EXCEPT !.copy = c, !.at = "delete book"]
        ELSE [q EXCEPT !.copy = c, !.at = IF c = 0 THEN "done" ELSE IF RowFirst THEN "mark copy" ELSE "rm copy"] IN
  /\ Turn(<<"req", r>>, "get copy")
  /\ req' = [req EXCEPT ![r] = next]
  /\ job' = Stopped(next)
  /\ line' = Next1(<<"req", r>>, next.at)
  /\ told' = IF q.kind = "cancel" /\ q.job # 0 /\ c = 0 THEN told \cup {q.job} ELSE told
  /\ UNCHANGED <<counts, active, parked, rows, disk>>

(* Only with "convert again": the converted book goes before anyone knows if a new one can start. *)
GetCopyToReplace(r) ==
  LET next == [req[r] EXCEPT !.copy = copy[req[r].book], !.at = IF copy[req[r].book] # 0 THEN "rm copy" ELSE StartConvert(req[r]).at,
                             !.todo = IF copy[req[r].book] # 0 THEN {} ELSE StartConvert(req[r]).todo] IN
  /\ Turn(<<"req", r>>, "get copy to replace")
  /\ req' = [req EXCEPT ![r] = next]
  /\ line' = Next1(<<"req", r>>, next.at)
  /\ UNCHANGED <<job, counts, active, parked, rows, disk, told>>

DeleteCopyToReplace(r) ==
  LET next == StartConvert(req[r]) IN
  /\ Turn(<<"req", r>>, "delete copy to replace")
  /\ copy' = [copy EXCEPT ![req[r].book] = IF @ = req[r].copy THEN 0 ELSE @]
  /\ req' = [req EXCEPT ![r] = next]
  /\ line' = Next1(<<"req", r>>, next.at)
  /\ UNCHANGED <<job, counts, active, parked, book, status, disk, told>>

(* claimConvertSlot: one UPDATE that only works while no row is "running". The second look and Calibre's start *)
(* are in the same turn.                                                                                      *)
ClaimConvertSlot(r) ==
  LET b == req[r].book
      free == book[b] /\ \A other \in Books : status[other] # "running"
      late == LooksTwice /\ \E other \in Books : active[other] # 0
      at == IF free /\ late THEN "give back" ELSE "done" IN
  /\ Turn(<<"req", r>>, "claim")
  /\ req' = [req EXCEPT ![r].at = at]
  /\ line' = Next1(<<"req", r>>, at)
  /\ IF free /\ late
     THEN /\ status' = [status EXCEPT ![b] = "running"]
          /\ UNCHANGED <<begun, job, active>>
     ELSE IF free
     THEN /\ begun' = begun + 1
          /\ status' = [status EXCEPT ![b] = "running"]
          /\ job' = [job EXCEPT ![begun + 1] = [NoJob EXCEPT !.book = b, !.at = "converting"]]
          /\ active' = [active EXCEPT ![b] = begun + 1]
     ELSE UNCHANGED <<begun, status, job, active>>
  /\ UNCHANGED <<asked, stops, failures, parked, book, copy, disk, told>>

(* recordStatusWrite in startConvert, only with LooksTwice: another job is still on the map, so the slot goes *)
(* back and the answer is "busy".                                                                             *)
GiveBack(r) ==
  LET b == req[r].book IN
  /\ Turn(<<"req", r>>, "give back")
  /\ \/ /\ status' = [status EXCEPT ![b] = IF book[b] THEN "none" ELSE @]
        /\ parked' = [parked EXCEPT ![b] = "nothing"]
        /\ UNCHANGED failures
     \/ /\ failures < MaxFailures
        /\ failures' = failures + 1
        /\ parked' = [parked EXCEPT ![b] = "none"]
        /\ UNCHANGED status
  /\ req' = [req EXCEPT ![r].at = "done"]
  /\ line' = Tail(line)
  /\ UNCHANGED <<job, asked, begun, stops, active, book, copy, disk, told>>

(* recordStatusWrite with a reset, in cancelConvert. A write that fails is kept, and Cancel is answered anyway. *)
RecordReset(r) ==
  LET q == req[r]
      b == q.book
      next == [q EXCEPT !.at = IF q.kind = "cancel" THEN "done" ELSE IF ReadsCopy = "first" THEN "delete book" ELSE "get copy"] IN
  /\ Turn(<<"req", r>>, "reset")
  /\ \/ /\ status' = [status EXCEPT ![b] = IF book[b] THEN "none" ELSE @]
        /\ parked' = [parked EXCEPT ![b] = "nothing"]
        /\ UNCHANGED failures
     \/ /\ failures < MaxFailures
        /\ failures' = failures + 1
        /\ parked' = [parked EXCEPT ![b] = "none"]
        /\ UNCHANGED status
  /\ req' = [req EXCEPT ![r] = next]
  /\ line' = Next1(<<"req", r>>, next.at)
  /\ told' = IF q.kind = "cancel" THEN told \cup {q.job} ELSE told
  /\ UNCHANGED <<job, asked, begun, stops, active, book, copy, disk>>

(* cancelConvert, only with "waits": job.ended has settled, and what the job left is read now. *)
JobIsOver(r) ==
  /\ req[r].at = "wait"
  /\ job[req[r].job].at = "done"
  /\ req' = [req EXCEPT ![r].at = IF req[r].kind = "delete" /\ ReadsCopy = "first" THEN "delete book" ELSE "get copy"]
  /\ line' = Append(line, <<"req", r>>)
  /\ UNCHANGED <<job, counts, active, parked, rows, disk, told>>

(* deleteConversion, only with RowFirst: the marker, for a stop between the row and the file. *)
MarkCopy(r) ==
  /\ req[r].at = "mark copy"
  /\ mark' = [mark EXCEPT ![req[r].copy] = TRUE]
  /\ req' = [req EXCEPT ![r].at = "delete copy"]
  /\ line' = Append(line, <<"req", r>>)
  /\ UNCHANGED <<job, counts, active, parked, rows, temp, file, told>>

(* discardWithMarker, with RowFirst: the file, then its marker. A stop between the two leaves a marker without a *)
(* file, which Restart takes away. Without RowFirst the file goes before the row.                               *)
RmCopy(r) ==
  LET q == req[r]
      last == RowFirst /\ q.kind = "cancel"
      at == IF q.kind = "convert again" THEN "delete copy to replace" ELSE IF last THEN "done" ELSE "delete copy" IN
  /\ q.at = "rm copy"
  /\ file' = [file EXCEPT ![q.copy] = FALSE]
  /\ mark' = IF last THEN [mark EXCEPT ![q.copy] = FALSE] ELSE mark
  /\ told' = IF last /\ q.job # 0 THEN told \cup {q.job} ELSE told
  /\ req' = [req EXCEPT ![r].at = at]
  /\ line' = Joins(<<"req", r>>, at)
  /\ UNCHANGED <<job, counts, active, parked, rows, temp>>

(* library-store.ts, deleteConvertedBook: the row and "none" in one transaction, with Together. A second Cancel *)
(* finds no row and leaves the status alone, which may be a new conversion's by now.                           *)
DeleteCopy(r) ==
  LET q == req[r]
      there == copy[q.book] = q.copy
      at == IF RowFirst THEN "rm copy" ELSE IF Together THEN "done" ELSE "reset after delete" IN
  /\ Turn(<<"req", r>>, "delete copy")
  /\ copy' = IF there THEN [copy EXCEPT ![q.book] = 0] ELSE copy
  /\ status' = IF Together /\ there THEN [status EXCEPT ![q.book] = "none"] ELSE status
  /\ parked' = IF Together /\ there THEN [parked EXCEPT ![q.book] = "nothing"] ELSE parked
  /\ told' = IF at = "done" /\ q.job # 0 THEN told \cup {q.job} ELSE told
  /\ req' = [req EXCEPT ![r].at = at]
  /\ line' = Next1(<<"req", r>>, at)
  /\ UNCHANGED <<job, counts, active, book, disk>>

ResetAfterDelete(r) ==
  LET q == req[r]
      b == q.book IN
  /\ Turn(<<"req", r>>, "reset after delete")
  /\ \/ /\ status' = [status EXCEPT ![b] = IF book[b] THEN "none" ELSE @]
        /\ UNCHANGED failures
     \/ /\ failures < MaxFailures
        /\ failures' = failures + 1
        /\ UNCHANGED status
  /\ req' = [req EXCEPT ![r].at = "done"]
  /\ line' = Tail(line)
  /\ told' = IF q.job # 0 THEN told \cup {q.job} ELSE told
  /\ UNCHANGED <<job, asked, begun, stops, active, parked, book, copy, disk>>

(* deleteBookWithArtifacts: the row goes, and its converted book with it (ON DELETE CASCADE). In the same turn *)
(* it looks into the jobs map again, and stops a conversion that started since the first look. That one's reset *)
(* finds no row, so it isn't a step here.                                                                      *)
DeleteBook(r) ==
  LET b == req[r].book
      j == active[b] IN
  /\ Turn(<<"req", r>>, "delete book")
  /\ book' = [book EXCEPT ![b] = FALSE]
  /\ copy' = [copy EXCEPT ![b] = 0]
  /\ status' = [status EXCEPT ![b] = "none"]
  /\ req' = [req EXCEPT ![r].at = "rm files"]
  /\ line' = Tail(line)
  /\ job' = IF j # 0 /\ ~job[j].finishing THEN [job EXCEPT ![j].cancelled = TRUE] ELSE job
  /\ UNCHANGED <<counts, active, parked, disk, told>>

(* deleteBookWithArtifacts: then the files, the converted one if it was seen before. *)
RmFiles(r) ==
  /\ req[r].at = "rm files"
  /\ file' = IF req[r].copy # 0 THEN [file EXCEPT ![req[r].copy] = FALSE] ELSE file
  /\ req' = [req EXCEPT ![r].at = "done"]
  /\ UNCHANGED <<job, line, counts, active, parked, rows, temp, mark, told>>

(* ----------------------------- the conversion ---------------------------- *)

(* calibre.service.ts: the process ends by itself or by SIGKILL, whole or not. It runs for seconds at least, *)
(* so whatever waits in the line is through before it ends by itself.                                       *)
CalibreEnds(j, good) ==
  /\ job[j].at = "converting"
  /\ job[j].cancelled \/ line = <<>>
  /\ temp' = [temp EXCEPT ![job[j].book] = TRUE]
  /\ job' = [job EXCEPT ![j].at = IF job[j].cancelled THEN "discard" ELSE IF good THEN "grade" ELSE "discard, then fail"]
  /\ UNCHANGED <<req, line, counts, active, parked, rows, file, mark, told>>

(* finishJob: stat and gradeEpub, then finishUnlessCancelled. It is the last look, and marks the job as finishing *)
(* in the same turn. The marker of the converted file is written next.                                           *)
GradeEpub(j) ==
  /\ job[j].at = "grade"
  /\ job' = [job EXCEPT ![j].at = IF job[j].cancelled THEN "discard" ELSE "rename", ![j].finishing = ~job[j].cancelled]
  /\ mark' = IF Marks /\ ~job[j].cancelled THEN [mark EXCEPT ![j] = TRUE] ELSE mark
  /\ UNCHANGED <<req, line, counts, active, parked, rows, temp, file, told>>

(* finishJob: rename(job.targetPath, finalPath). *)
RenameOutput(j) ==
  LET at == IF LateCancel = "looks again" /\ job[j].cancelled THEN "discard file" ELSE "insert" IN
  /\ job[j].at = "rename"
  /\ temp' = [temp EXCEPT ![job[j].book] = FALSE]
  /\ file' = [file EXCEPT ![j] = TRUE]
  /\ job' = [job EXCEPT ![j].at = at]
  /\ line' = Joins(<<"job", j>>, at)
  /\ UNCHANGED <<req, counts, active, parked, rows, mark, told>>

(* insertConvertedBook: the source is read, the row added and the status written, in one transaction with Together. *)
(* Without the source it throws.                                                                                   *)
InsertConvertedBook(j) ==
  LET b == job[j].book
      at == IF ~book[b] THEN "discard file, then fail"
            ELSE IF ~Together THEN "write status"
            ELSE IF Marks THEN "remove marker" ELSE "done"
      whole == at \in {"remove marker", "done"} IN
  /\ Turn(<<"job", j>>, "insert")
  /\ job' = [job EXCEPT ![j].at = at, ![j].write = "ready"]
  /\ line' = Next1(<<"job", j>>, at)
  /\ copy' = IF book[b] THEN [copy EXCEPT ![b] = j] ELSE copy
  /\ status' = IF whole THEN [status EXCEPT ![b] = "ready"] ELSE status
  /\ parked' = IF whole THEN [parked EXCEPT ![b] = "nothing"] ELSE parked
  /\ active' = IF at = "done" THEN [active EXCEPT ![b] = 0] ELSE active
  /\ UNCHANGED <<req, counts, book, disk, told>>

(* finishJob: the marker goes, then the finally takes the job off the map. *)
RemoveMarker(j) ==
  /\ job[j].at = "remove marker"
  /\ mark' = [mark EXCEPT ![j] = FALSE]
  /\ job' = [job EXCEPT ![j].at = "done"]
  /\ active' = [active EXCEPT ![job[j].book] = 0]
  /\ UNCHANGED <<req, line, counts, parked, rows, temp, file, told>>

(* abandonIfCancelled: discard(job.targetPath), then the finally takes the job off the map. *)
Abandon(j) ==
  /\ job[j].at \in {"discard", "discard file"}
  /\ temp' = [temp EXCEPT ![job[j].book] = FALSE]
  /\ file' = [file EXCEPT ![j] = FALSE]
  /\ mark' = [mark EXCEPT ![j] = FALSE]
  /\ job' = [job EXCEPT ![j].at = "done"]
  /\ active' = [active EXCEPT ![job[j].book] = 0]
  /\ UNCHANGED <<req, line, counts, parked, rows, told>>

(* fail(): discard, then the status "failed". A marked file goes before its marker. *)
Fail(j) ==
  /\ job[j].at \in {"discard, then fail", "discard file, then fail"}
  /\ temp' = [temp EXCEPT ![job[j].book] = FALSE]
  /\ file' = [file EXCEPT ![j] = FALSE]
  /\ mark' = [mark EXCEPT ![j] = FALSE]
  /\ job' = [job EXCEPT ![j].at = "write status", ![j].write = "failed"]
  /\ line' = Append(line, <<"job", j>>)
  /\ UNCHANGED <<req, counts, active, parked, rows, told>>

(* recordStatusWrite in fail(), then the finally takes the job off the map. Without Together also for "ready". *)
RecordStatusWrite(j) ==
  LET b == job[j].book IN
  /\ Turn(<<"job", j>>, "write status")
  /\ \/ /\ status' = [status EXCEPT ![b] = IF book[b] THEN job[j].write ELSE @]
        /\ parked' = [parked EXCEPT ![b] = "nothing"]
        /\ UNCHANGED failures
     \/ /\ failures < MaxFailures
        /\ failures' = failures + 1
        /\ parked' = [parked EXCEPT ![b] = job[j].write]
        /\ UNCHANGED status
  /\ mark' = [mark EXCEPT ![j] = FALSE]
  /\ job' = [job EXCEPT ![j].at = "done"]
  /\ active' = [active EXCEPT ![b] = 0]
  /\ line' = Tail(line)
  /\ UNCHANGED <<req, asked, begun, stops, book, copy, temp, file, told>>

(* The server is killed and starts again: reapInterruptedConversions, then sweepInterruptedOutputs, then it   *)
(* listens. settleConvertStatuses is left out: it repairs what older code left, and the rules hold without it. *)
(* A kill between a deleted book's row and its files leaves them all, the source's too. That is not about      *)
(* converting, so here the files still go.                                                                     *)
Restart ==
  /\ stops < MaxStops
  /\ stops' = stops + 1
  /\ req' = [r \in Requests |-> [req[r] EXCEPT !.at = "done"]]
  /\ job' = [j \in Jobs |-> IF job[j].at = "not started" THEN job[j] ELSE [job[j] EXCEPT !.at = "done"]]
  /\ line' = <<>>
  /\ active' = [b \in Books |-> 0]
  /\ parked' = [b \in Books |-> "nothing"]
  /\ status' = [b \in Books |-> IF status[b] = "running" THEN "failed" ELSE status[b]]
  /\ temp' = [b \in Books |-> FALSE]
  /\ file' = [j \in Jobs |-> /\ file[j]
                            /\ ~(mark[j] /\ copy[job[j].book] # j)
                            /\ \A r \in Requests : ~(req[r].at = "rm files" /\ req[r].copy = j)]
  /\ mark' = [j \in Jobs |-> FALSE]
  /\ UNCHANGED <<asked, begun, failures, book, copy, told>>

Next ==
  \/ \E kind \in Kinds, b \in Books : Request(kind, b)
  \/ \E r \in Requests : GetBook(r)
  \/ \E r \in Requests : FlushPending(r)
  \/ \E r \in Requests : GetConvertedBook(r)
  \/ \E r \in Requests : GetCopyToReplace(r)
  \/ \E r \in Requests : DeleteCopyToReplace(r)
  \/ \E r \in Requests : ClaimConvertSlot(r)
  \/ \E r \in Requests : GiveBack(r)
  \/ \E r \in Requests : RecordReset(r)
  \/ \E r \in Requests : JobIsOver(r)
  \/ \E r \in Requests : MarkCopy(r)
  \/ \E r \in Requests : RmCopy(r)
  \/ \E r \in Requests : DeleteCopy(r)
  \/ \E r \in Requests : ResetAfterDelete(r)
  \/ \E r \in Requests : DeleteBook(r)
  \/ \E r \in Requests : RmFiles(r)
  \/ \E j \in Jobs, good \in BOOLEAN : CalibreEnds(j, good)
  \/ \E j \in Jobs : GradeEpub(j)
  \/ \E j \in Jobs : RenameOutput(j)
  \/ \E j \in Jobs : InsertConvertedBook(j)
  \/ \E j \in Jobs : RemoveMarker(j)
  \/ \E j \in Jobs : Abandon(j)
  \/ \E j \in Jobs : Fail(j)
  \/ \E j \in Jobs : RecordStatusWrite(j)
  \/ Restart

Spec == Init /\ [][Next]_vars

(* --------------------------------- rules --------------------------------- *)

Quiet == (\A r \in Requests : req[r].at = "done") /\ (\A j \in Jobs : job[j].at \in {"not started", "done"})

(* After "cancelled" was answered, no converted book appears. *)
CancelledMeansNoBook == \A j \in told : copy[job[j].book] # j

(* One conversion runs at a time. *)
OneAtATime == Cardinality({j \in Jobs : job[j].at \notin {"not started", "done"}}) <= 1

(* Once nothing runs, no file is left that no book has, and no marker. *)
NoFileIsLeft ==
  Quiet => (\A b \in Books : ~temp[b]) /\ (\A j \in Jobs : ~mark[j] /\ (file[j] => copy[job[j].book] = j))

(* Once nothing runs and no write is kept for later, the status says what happened: "ready" with a *)
(* converted book to open, and "running" never.                                                    *)
StatusIsTrue ==
  Quiet => \A b \in Books : book[b] /\ parked[b] = "nothing" => status[b] # "running" /\ (status[b] = "ready" <=> copy[b] # 0)

(* Once nothing runs, every converted book has its file. *)
AConvertedBookOpens == Quiet => \A b \in Books : copy[b] # 0 => file[copy[b]]
=============================================================================
