------------------------------- MODULE Notes -------------------------------
(***************************************************************************)
(* A note saves itself while someone writes in it, on two devices, in two  *)
(* tabs, or in one tab that leaves the note and comes back. A save can     *)
(* fail, or be stored while its answer is lost. The browser keeps a copy   *)
(* of what is not saved yet.                                               *)
(***************************************************************************)
EXTENDS Naturals, Sequences, FiniteSets

CONSTANTS
  Places,       \* where the note is open: "two devices", "two tabs", "one tab", or
                \* "there and back" (a tab, another device, then the first tab again)
  MaxTexts,     \* how many texts there are, the one the note starts with included
  MaxFailures,  \* how many requests fail
  TypesBack,    \* TRUE: someone also types the title back to what it was when the note opened
  ServerChecks, \* what updateNote asks of a save:
                \*   "nothing"  the last save wins
                \*   "version"  a save names the version it was made from, and any other is refused (the code today)
                \*   "version, read first"  the same, looked up in a statement before the UPDATE
  MadeFrom,     \* the version a save names:
                \*   "screen"  the one the text on the screen was made from (the code today)
                \*   "query"   the newest one this tab has read
  Answers,      \* what a save is answered with:
                \*   "read again"  a second SELECT after the UPDATE
                \*   "own write"   the row this save wrote (the code today)
  Recognises,   \* which text on the server a refused page knows for its own, and saves over without asking:
                \*   "none", "the last" (the last save that got no answer), or "all" (every one since the last
                \*   answer, the code today)
  TakesNewer,   \* TRUE: an editor with nothing unsaved shows a newer text when the window gets the focus (the code today)
  BackCounts,   \* TRUE: a title typed back is a change like any other (the code today). FALSE: it is none
  Copies        \* how many copies the browser keeps:
                \*   "one a note"     every editor of the note shares it
                \*   "one an editor"  each editor has its own, and clears only that (the code today)

Editors == 1..3
Slots == 1..6
Texts == 1..MaxTexts
NoRequest == [stage |-> "none", text |-> 0, mark |-> 0, base |-> 0, answer |-> 0]
NoBanner == [slot |-> 0, text |-> 0]

VARIABLES
  place,     \* one of Places
  texts,     \* how many texts there are so far. Each has a number of its own
  failures,  \* requests that failed so far
  over,      \* [Texts -> the texts it was written over, all the way back]
  content,   \* [Texts -> the first text that says the same]
  stored,    \* every text the server stored, in order. The last one is the note. A version is a place in it
  unseen,    \* texts a save replaced though whoever wrote it had never seen them
  thrown,    \* texts a person threw away with Discard
  copy,      \* [Slots -> the text the browser keeps, 0 for none]
  cache,     \* [tab -> the version in react-query's cache, 0 for none]
  ed         \* [Editors -> one opening of NoteEditor: see Closed]

vars == <<place, texts, failures, over, content, stored, unseen, thrown, copy, cache, ed>>

Closed == [
  page      |-> "not open",  \* then "open", then "left"
  screen    |-> 0,           \* the text on the screen
  opened    |-> 0,           \* seeded: the text it opened with
  marked    |-> 0,           \* versionRef: the last text that markDirty saw
  acked     |-> 0,           \* ackedRef: the mark of the last save that was answered
  confirmed |-> 0,           \* the text this editor knows to be stored
  base      |-> 0,           \* the version the text on the screen was made from
  failing   |-> FALSE,       \* status
  request   |-> NoRequest,   \* the save on its way: "sent", "looked up", "stored", "answered" or "refused"
  queued    |-> FALSE,       \* queuedRef: one more save waits for it
  sent      |-> {},          \* every text this editor sent
  lost      |-> {},          \* the texts of the saves that got no answer, since the last one that did
  refused   |-> 0,           \* the version the server had when it refused, while the page asks what to do
  banner    |-> NoBanner,    \* recovered: the copy on offer
  slot      |-> 0,           \* where this editor's copy goes
  restored  |-> NoBanner]    \* a copy that is on the screen now, until it is kept somewhere else

Tab(e) == IF place = "one tab" \/ (place = "there and back" /\ e = 3) THEN 1 ELSE e
Browser(e) == IF place = "two tabs" THEN 1 ELSE Tab(e)
HowMany == IF place = "there and back" THEN 3 ELSE 2

Version == Len(stored)
Note == stored[Version]
Knows(newer, older) == older = newer \/ older \in over[newer]
HasSeen(newer, older) == \E t \in over[newer] \cup {newer} : content[t] = content[older]
Dirty(x) == x.marked # x.acked
Busy(x) == x.request.stage # "none"

Init ==
  /\ place \in Places
  /\ texts = 1
  /\ failures = 0
  /\ over = [t \in Texts |-> {}]
  /\ content = [t \in Texts |-> t]
  /\ stored = <<1>>
  /\ unseen = {}
  /\ thrown = {}
  /\ copy = [s \in Slots |-> 0]
  /\ cache = [t \in Editors |-> 0]
  /\ ed = [e \in Editors |-> Closed]

(* ------------------------------ in the page ------------------------------ *)

SlotFor(e) == IF Copies = "one a note" THEN Browser(e) ELSE e
SlotsSeenBy(e) == {s \in Slots : copy[s] # 0 /\ (IF Copies = "one a note" THEN s = Browser(e)
                                                 ELSE Browser(IF s > 3 THEN s - 3 ELSE s) = Browser(e))}

(* NoteEditor.tsx, keepCopy: with a banner too. With one copy a note, an open banner kept that copy as it was. *)
Copying(x) == Copies = "one an editor" \/ x.banner = NoBanner

(* The copies, after keepCopy has put the text on the screen in this editor's place. A restored copy goes *)
(* after that, if it is still the one that was on offer.                                                *)
WithCopy(x) == [s \in Slots |->
  IF s = x.slot THEN x.screen
  ELSE IF s = x.restored.slot /\ copy[s] = x.restored.text THEN 0 ELSE copy[s]]

(* use-notes.ts, the body of a run: it takes the draft and the version of this moment. *)
Sent(e, x) == [x EXCEPT !.queued = FALSE, !.sent = @ \cup {x.screen}, !.request =
  [stage |-> "sent", text |-> x.screen, mark |-> x.marked, answer |-> 0,
   base |-> IF MadeFrom = "screen" THEN x.base ELSE cache[Tab(e)]]]

(* use-notes.ts, save(): one request at a time, and one more waits. *)
Saving(e, x) == IF Busy(x) THEN [x EXCEPT !.queued = TRUE] ELSE Sent(e, x)

(* use-notes.ts, tailRef: when a run ends, the next one goes out if there is still something to save. *)
NextRun(e, x) == IF x.queued /\ Dirty(x) THEN Sent(e, x) ELSE [x EXCEPT !.queued = FALSE, !.request = NoRequest]

(* use-notes.ts, useNote: the cache first, then the server. NoteEditor.tsx seeds the screen from the first *)
(* text it gets, and offers the newest copy that says something else (readOtherNoteStashes).               *)
OpenNote(e) ==
  LET v == IF cache[Tab(e)] # 0 THEN cache[Tab(e)] ELSE Version
      t == stored[v]
      old == {s \in SlotsSeenBy(e) : content[copy[s]] = content[t]}
      offer == SlotsSeenBy(e) \ old
      shown == CHOOSE s \in offer : \A other \in offer : copy[s] >= copy[other]
  IN
  /\ e <= HowMany
  /\ ed[e].page = "not open"
  /\ \A d \in 1..(e - 1) : IF Tab(d) = Tab(e) THEN ed[d].page = "left" ELSE ed[d].page # "not open"
  /\ ed' = [ed EXCEPT ![e] = [Closed EXCEPT
       !.page = "open", !.screen = t, !.opened = t, !.marked = t, !.acked = t, !.confirmed = t, !.base = v,
       !.slot = SlotFor(e), !.banner = IF offer = {} THEN NoBanner ELSE [slot |-> shown, text |-> copy[shown]]]]
  /\ copy' = [s \in Slots |-> IF s \in old THEN 0 ELSE copy[s]]
  /\ cache' = [cache EXCEPT ![Tab(e)] = v]
  /\ UNCHANGED <<place, texts, failures, over, content, stored, unseen, thrown>>

(* NoteEditor.tsx, the effect on [title, pages]: markDirty. *)
Type(e) ==
  LET t == texts + 1 IN
  /\ ed[e].page = "open"
  /\ texts < MaxTexts
  /\ texts' = t
  /\ over' = [over EXCEPT ![t] = over[ed[e].screen] \cup {ed[e].screen}]
  /\ ed' = [ed EXCEPT ![e].screen = t, ![e].marked = t]
  /\ UNCHANGED <<place, failures, content, stored, unseen, thrown, copy, cache>>

(* The same effect when the title is again what it was at the start: markDirty, unless BackCounts is FALSE. *)
TypeTheTitleBack(e) ==
  LET t == texts + 1 IN
  /\ TypesBack
  /\ ed[e].page = "open"
  /\ content[ed[e].screen] # content[ed[e].opened]
  /\ texts < MaxTexts
  /\ texts' = t
  /\ over' = [over EXCEPT ![t] = over[ed[e].screen] \cup {ed[e].screen}]
  /\ content' = [content EXCEPT ![t] = content[ed[e].opened]]
  /\ ed' = [ed EXCEPT ![e].screen = t, ![e].marked = IF BackCounts THEN t ELSE @]
  /\ UNCHANGED <<place, failures, stored, unseen, thrown, copy, cache>>

(* NoteEditor.tsx, saveWithCopy, 900 ms after the last change or 5 s after the first. While the page asks *)
(* about another text it keeps the copy and sends nothing.                                                *)
SaveWithCopy(e) ==
  LET x == IF Copying(ed[e]) THEN [ed[e] EXCEPT !.restored = NoBanner] ELSE ed[e] IN
  /\ ed[e].page = "open"
  /\ Dirty(ed[e])
  /\ ~ed[e].queued
  /\ copy' = IF Copying(ed[e]) THEN WithCopy(ed[e]) ELSE copy
  /\ ed' = [ed EXCEPT ![e] = IF x.refused = 0 THEN Saving(e, x) ELSE x]
  /\ UNCHANGED <<place, texts, failures, over, content, stored, unseen, thrown, cache>>

(* use-notes.ts, the interval of RETRY_MS while the status is "failing". *)
Retry(e) ==
  /\ ed[e].page = "open"
  /\ ed[e].failing
  /\ Dirty(ed[e])
  /\ ~Busy(ed[e])
  /\ ed[e].refused = 0
  /\ ed' = [ed EXCEPT ![e] = Sent(e, ed[e])]
  /\ UNCHANGED <<place, texts, failures, over, content, stored, unseen, thrown, copy, cache>>

(* NoteEditor.tsx, flush, when the editor goes away: "Notes", another page, a closed tab, a login page. When *)
(* another profile takes over, use-notes.ts sends nothing: that is this step and then SaveIsLost.            *)
Leave(e) ==
  LET gone == [ed[e] EXCEPT !.page = "left"] IN
  /\ ed[e].page = "open"
  /\ copy' = IF Dirty(gone) /\ Copying(gone) THEN WithCopy(gone) ELSE copy
  /\ ed' = [ed EXCEPT ![e] = IF Dirty(gone) /\ gone.refused = 0 THEN Saving(e, gone) ELSE gone]
  /\ UNCHANGED <<place, texts, failures, over, content, stored, unseen, thrown, cache>>

(* react-query asks again when the window gets the focus, or when a note opens from the cache. Then *)
(* useNoteNews in use-notes.ts and takeNewer in NoteEditor.tsx. A copy on offer that says the same   *)
(* as the newer text goes from the screen.                                                           *)
Refetch(e) ==
  LET clean == ~Dirty(ed[e]) /\ ~Busy(ed[e]) /\ ed[e].refused = 0
      b == ed[e].banner
      offer == IF b # NoBanner /\ content[b.text] = content[Note] THEN NoBanner ELSE b IN
  /\ ed[e].page = "open"
  /\ cache[Tab(e)] < Version \/ (TakesNewer /\ clean /\ ed[e].base < Version)
  /\ cache' = [cache EXCEPT ![Tab(e)] = Version]
  /\ ed' = IF TakesNewer /\ clean
           THEN [ed EXCEPT ![e].screen = Note, ![e].opened = Note, ![e].marked = Note, ![e].acked = Note,
                           ![e].confirmed = Note, ![e].base = Version, ![e].banner = offer]
           ELSE ed
  /\ UNCHANGED <<place, texts, failures, over, content, stored, unseen, thrown, copy>>

(* NoteEditor.tsx, restoreRecovered: the button "Restore them". A question about another text goes first. *)
RestoreRecovered(e) ==
  LET t == texts + 1
      old == ed[e].banner.text IN
  /\ ed[e].page = "open"
  /\ ed[e].banner # NoBanner
  /\ ed[e].refused = 0
  /\ texts < MaxTexts
  /\ texts' = t
  /\ over' = [over EXCEPT ![t] = over[ed[e].screen] \cup {ed[e].screen} \cup over[old] \cup {old}]
  /\ content' = [content EXCEPT ![t] = content[old]]
  /\ ed' = [ed EXCEPT ![e].screen = t, ![e].marked = t, ![e].banner = NoBanner,
                      ![e].restored = IF Copies = "one an editor" THEN ed[e].banner ELSE NoBanner]
  /\ UNCHANGED <<place, failures, stored, unseen, thrown, copy, cache>>

(* NoteEditor.tsx, discardRecovered: the button "Discard". *)
DiscardRecovered(e) ==
  LET b == ed[e].banner IN
  /\ ed[e].page = "open"
  /\ b # NoBanner
  /\ thrown' = thrown \cup {b.text}
  /\ copy' = IF Copies = "one a note" \/ copy[b.slot] = b.text THEN [copy EXCEPT ![b.slot] = 0] ELSE copy
  /\ ed' = [ed EXCEPT ![e].banner = NoBanner]
  /\ UNCHANGED <<place, texts, failures, over, content, stored, unseen, cache>>

(* ------------------------------ on the server ---------------------------- *)

(* Only with "version, read first": a SELECT that compares, before the UPDATE. *)
LookUp(e) ==
  /\ ServerChecks = "version, read first"
  /\ ed[e].request.stage = "sent"
  /\ ed' = IF ed[e].request.base = Version THEN [ed EXCEPT ![e].request.stage = "looked up"]
           ELSE [ed EXCEPT ![e].request.answer = Version, ![e].request.stage = "refused"]
  /\ UNCHANGED <<place, texts, failures, over, content, stored, unseen, thrown, copy, cache>>

(* notes/store.ts, updateNote: one UPDATE, which returns the row. With "version", the version it names is *)
(* part of the WHERE. A refused save is answered with the note that notes/service.ts, saveNote, reads.     *)
UpdateNote(e) ==
  LET r == ed[e].request
      good == ServerChecks # "version" \/ r.base = Version IN
  /\ r.stage = IF ServerChecks = "version, read first" THEN "looked up" ELSE "sent"
  /\ IF good
     THEN /\ stored' = Append(stored, r.text)
          /\ unseen' = IF HasSeen(r.text, Note) THEN unseen ELSE unseen \cup {Note}
          /\ ed' = [ed EXCEPT ![e].request.answer = Version + 1,
                              ![e].request.stage = IF Answers = "own write" THEN "answered" ELSE "stored"]
     ELSE /\ ed' = [ed EXCEPT ![e].request.answer = Version, ![e].request.stage = "refused"]
          /\ UNCHANGED <<stored, unseen>>
  /\ UNCHANGED <<place, texts, failures, over, content, thrown, copy, cache>>

(* Only with "read again": notes/service.ts, saveNote, until 2026-12-22 had a SELECT after the UPDATE. *)
GetNote(e) ==
  /\ ed[e].request.stage = "stored"
  /\ ed' = [ed EXCEPT ![e].request.answer = Version, ![e].request.stage = "answered"]
  /\ UNCHANGED <<place, texts, failures, over, content, stored, unseen, thrown, copy, cache>>

(* ------------------------------ the answer ------------------------------- *)

(* use-notes.ts, after the await, then dropCopy: a copy that is stored is cleared. A newer text that *)
(* react-query read in the meantime stays in its cache.                                              *)
OnSaved(e) ==
  LET r == ed[e].request
      x == [ed[e] EXCEPT !.acked = r.mark, !.confirmed = r.text, !.base = r.answer, !.failing = FALSE, !.lost = {}] IN
  /\ r.stage = "answered"
  /\ cache' = [cache EXCEPT ![Tab(e)] = IF @ > r.answer THEN @ ELSE r.answer]
  /\ copy' = IF Copying(x) /\ ~Dirty(x) THEN [copy EXCEPT ![x.slot] = 0] ELSE copy
  /\ ed' = [ed EXCEPT ![e] = NextRun(e, x)]
  /\ UNCHANGED <<place, texts, failures, over, content, stored, unseen, thrown>>

Failed(x) == [x EXCEPT !.failing = TRUE, !.lost = {x.request.text} \cup (IF Recognises = "all" THEN @ ELSE {})]

(* use-notes.ts, the catch: the network is down, the server is away, the session has ended. *)
SaveIsLost(e) ==
  /\ failures < MaxFailures
  /\ ed[e].request.stage = "sent"
  /\ failures' = failures + 1
  /\ ed' = [ed EXCEPT ![e] = NextRun(e, Failed(ed[e]))]
  /\ UNCHANGED <<place, texts, over, content, stored, unseen, thrown, copy, cache>>

(* The same catch, when the server stored the text and the page never hears of it. *)
AnswerIsLost(e) ==
  /\ failures < MaxFailures
  /\ ed[e].request.stage \in {"stored", "answered"}
  /\ failures' = failures + 1
  /\ ed' = [ed EXCEPT ![e] = NextRun(e, Failed(ed[e]))]
  /\ UNCHANGED <<place, texts, over, content, stored, unseen, thrown, copy, cache>>

(* ------------------------- only with ServerChecks ------------------------ *)

(* use-notes.ts, the catch, with a NoteChangedError. The server refused the save and sent the note it has. *)
(* The page stops saving and asks, except when that note is a save of its own whose answer was lost: then  *)
(* it goes on from there.                                                                                  *)
OnRefused(e) ==
  LET v == ed[e].request.answer
      mine == ed[e].lost \cup {ed[e].request.text, stored[ed[e].base]}
      own == Recognises # "none" /\ \E t \in mine : content[t] = content[stored[v]]
      stop == [ed[e] EXCEPT !.request = NoRequest, !.queued = FALSE, !.failing = TRUE] IN
  /\ ed[e].request.stage = "refused"
  /\ IF own
     THEN /\ ed' = [ed EXCEPT ![e] = Sent(e, [ed[e] EXCEPT !.base = v])]
          /\ UNCHANGED copy
     ELSE /\ ed' = [ed EXCEPT ![e] = IF stop.page = "open" THEN [stop EXCEPT !.refused = v] ELSE stop]
          /\ copy' = IF Copying(stop) THEN WithCopy(stop) ELSE copy
  /\ UNCHANGED <<place, texts, failures, over, content, stored, unseen, thrown, cache>>

(* NoteEditor.tsx, keepMine, the button "Keep mine": the person has seen that there is another text, and *)
(* theirs goes over it.                                                                                  *)
KeepMine(e) ==
  LET theirs == stored[ed[e].refused]
      mine == ed[e].screen IN
  /\ ed[e].page = "open"
  /\ ed[e].refused # 0
  /\ over' = [over EXCEPT ![mine] = @ \cup over[theirs] \cup {theirs}]
  /\ ed' = [ed EXCEPT ![e].base = ed[e].refused, ![e].refused = 0]
  /\ UNCHANGED <<place, texts, failures, content, stored, unseen, thrown, copy, cache>>

(* NoteEditor.tsx, loadTheirs, the button "Load that text": theirs comes on the screen, and mine stays *)
(* as a copy. With a copy for each editor it is on offer at once, and what is typed next goes to a      *)
(* fresh one.                                                                                          *)
LoadThatText(e) ==
  LET v == ed[e].refused
      theirs == stored[v]
      mine == [slot |-> ed[e].slot, text |-> ed[e].screen] IN
  /\ ed[e].page = "open"
  /\ v # 0
  /\ ed[e].slot <= 3
  /\ copy' = WithCopy(ed[e])
  /\ ed' = [ed EXCEPT ![e] = [@ EXCEPT
       !.screen = theirs, !.opened = theirs, !.marked = theirs, !.acked = theirs, !.confirmed = theirs,
       !.base = v, !.refused = 0, !.failing = FALSE, !.lost = {}, !.restored = NoBanner,
       !.banner = IF Copies = "one an editor" THEN mine ELSE NoBanner,
       !.slot = IF Copies = "one an editor" THEN @ + 3 ELSE @]]
  /\ UNCHANGED <<place, texts, failures, over, content, stored, unseen, thrown, cache>>

Next == \E e \in Editors :
  \/ OpenNote(e)
  \/ Type(e)
  \/ TypeTheTitleBack(e)
  \/ SaveWithCopy(e)
  \/ Retry(e)
  \/ Leave(e)
  \/ Refetch(e)
  \/ RestoreRecovered(e)
  \/ DiscardRecovered(e)
  \/ LookUp(e)
  \/ UpdateNote(e)
  \/ GetNote(e)
  \/ OnSaved(e)
  \/ SaveIsLost(e)
  \/ AnswerIsLost(e)
  \/ OnRefused(e)
  \/ KeepMine(e)
  \/ LoadThatText(e)

Spec == Init /\ [][Next]_vars

(* --------------------------------- rules --------------------------------- *)

(* SaveButton.tsx: confirmed. *)
SaysSaved(x) == x.page = "open" /\ ~Busy(x) /\ ~x.failing /\ ~Dirty(x)

(* Where a text can still be: stored once, on its way, kept in the browser, on a screen that does not say *)
(* "Saved", or on offer. One that a person threw away counts too. A text that was typed over needs no     *)
(* place of its own, and one that says the same as another shares its place.                             *)
Somewhere ==
  {stored[v] : v \in 1..Version}
  \cup {ed[e].request.text : e \in {d \in Editors : Busy(ed[d])}}
  \cup {copy[s] : s \in {c \in Slots : copy[c] # 0}}
  \cup {ed[e].screen : e \in {d \in Editors : ed[d].queued \/ (ed[d].page = "open" /\ ~SaysSaved(ed[d]))}}
  \cup {ed[e].banner.text : e \in {d \in Editors : ed[d].page = "open" /\ ed[d].banner # NoBanner}}
  \cup thrown

(* What was typed is on the server or in this browser, or the editor says that it is not saved. *)
TypedTextIsKept == \A t \in 2..texts : \E s \in Somewhere, u \in 1..texts : content[u] = content[s] /\ Knows(u, t)

(* A save never replaces a text that whoever wrote it had not seen. *)
NothingIsReplacedUnseen == unseen = {}

(* A scope for the rule above, for one copy a note: only what happens while no recovered copy is on offer. *)
NoBannerIsOpen == \A e \in Editors : ed[e].banner = NoBanner

(* "Saved" is only shown for the text that was saved. *)
SavedMeansSaved == \A e \in Editors : SaysSaved(ed[e]) => ed[e].confirmed = ed[e].screen

(* The page never asks about a text that it sent itself. *)
NeverAsksAboutItsOwn ==
  \A e \in Editors : ed[e].page = "open" /\ ed[e].refused # 0 => stored[ed[e].refused] \notin ed[e].sent
=============================================================================
