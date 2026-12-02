---
summary: How the Jukebox works end to end — the bot account's allowlist, atrium-owned Players in SQLite, the command long-poll, the next-Track and status rules (restart, lost voice, stale reports), and the /jukebox page. Read before touching features/jukebox, apps/web/src/jukebox or just-a-bot's link.
updated: 2026-12-02
---

# Jukebox

just-a-bot plays atrium's music in Discord voice channels, and anyone signed in
steers it from `/jukebox` or from Discord's `/jukebox` command. Terms are in
[glossary-jukebox.md](glossary-jukebox.md). The calls are D55 (the bot's own
account and its allowlist, amended by D58), D56 (the Playlist is the library) and D57 (atrium
owns every Player, the bot long-polls). Built on 2026-10-08 and 2026-10-09: the `jukebox` role, the Jukebox API and the Jukebox page.

## Who may call what

The bot has its own local account whose role is `jukebox`
([D55](decisions.md), as amended by [D58](decisions.md)). It is made like any other account, with
`SEED_USERNAME=… SEED_PASSWORD=… SEED_ROLE=jukebox npm run seed:user`, and the
bot signs in to it with `POST /atrium-api/auth/login`, a password sign-in with
no browser, and sends the `atrium_session` cookie it gets back. A session
lasts at most 30 days, and 14 without use, so the bot must sign in again rather
than keep one cookie for good. Its password sign-ins share the lockout with
everyone's, so the deploy needs `AUTH_TRUSTED_PROXIES` (2026-10-27), or anyone's
wrong passwords lock the bot out too. The guard
([`plugins/auth`](../../apps/api/src/plugins/auth/index.ts)) sets
`request.jukeboxOnly` and limits that account to `/jukebox/*`, its own
`/auth/*` routes, and `GET /library/:id/file` and `/cover`, matched on the
route pattern. The file and cover handlers refuse anything not `audio`. The
role is one string in atrium's account row: `jukebox`, or anything else for
full access. The `/jukebox/bot/*` routes answer 403 `JUKEBOX_BOT_ONLY` to
anyone else, so only the bot reports status.

## State lives in atrium

`features/jukebox/` keeps one `jukebox_players` row per guild, plus its Queue,
its play history (newest 100) and the commands waiting for the bot. Every
change runs in one transaction on the single connection (D47), and a change
the bot must act on is written to `jukebox_commands`. The shared contract is
`packages/shared/src/jukebox.ts`, which also holds `comparePlaylistOrder`.

The bot holds `GET /jukebox/bot/commands?after=&wait=` open (at most 20 s,
measured live through Vite and the container on 2026-10-08). An in-process
emitter wakes it after the commit; it holds no database handle while it
waits. Audio never travels there: the bot fetches each Track from the library
file route, which records no open for it (2026-10-27), so the songs it plays do
not move up the home grid's "recently opened".

## The rules that are easy to get wrong

- **`playId`** goes up every time a Track starts, a repeat included. `advance`
  with an old `playId` changes nothing, which is how a skip racing a natural
  end advances once. `advance` on a Player already idle (a Stop that crossed
  the Track's end) answers `{play: null}` and starts nothing.
- **A restart is the fresh cursor.** A poll without `after` (just-a-bot takes
  one at ready) sends every playing or paused Player to idle, keeping its
  Queue.
- **A status report** carries state and position only for the current
  `playId`, and only while atrium has not already stopped that play. Stop,
  Leave and the end of the Playlist set idle without a new `playId`, so a
  report the bot sent before it saw the `stop` must not start the play again.
  No voice channel on the current play **in two reports running** means lost
  voice: idle. One such report is a voice reconnect (2026-10-27).
- **An idle report for the current play waits for the advance** (2026-10-27).
  The bot goes idle at a Track's end before it asks `advance`, so the report
  only stamps `idle_reported_at` and the Track stays current. With no
  `advance` within 5 s (`IDLE_REPORT_GRACE_MS`) the Player goes idle the next
  time anything reads or changes it, the page's listing included.
- **A report for an older play** changes only voice and liveness. The bot may
  not have reached the `join` and `play` atrium just queued.
- **A control that would start a song needs a voice channel** (2026-10-27):
  `play`, `resume`, `next`, `previous` and `playTrack` answer 409
  `NOT_IN_VOICE` while the Player has none. `join` sets it at once, so Join
  then Play works before the bot reports the channel.
- **Five failed songs in a row stop the Player** (2026-10-27). Each
  `advance(error)` counts, an `ended` one or going idle resets the count, and
  the fifth goes idle with a `failure` ("5 songs in a row would not play, the
  last …") that the next play clears. Without it the bot and atrium looped
  through the library as fast as HTTP allows when the media was missing.
- **Deleting a Track** goes through `deleteTrack` (2026-10-27), in the same
  transaction as the row: a Player's cursor on it moves to the Track before
  it, a playing current Track advances as if it had ended (the bot gets `play`,
  or `stop` at the end), and a paused one stops. The foreign keys alone would
  null the cursor, and a null cursor restarts the Playlist from its top.
- **Idle never keeps a current Track.**
- **History** gets a Track whenever it stops being current, except through
  Previous (two presses would swap the same two) and a `repeat: one` replay.
- **Online** means the bot was seen in the last 30 s. Each poll stamps every
  Player, because one bot process serves every guild and reports idle guilds
  only on change. The cost: a guild the bot has left still shows online while
  the bot runs. Nothing removes a Player today.

## The page

`apps/web/src/jukebox/` polls `GET /jukebox/players` every 1.5 s while visible
and puts each write's returned `Player` straight into the cache. While playing,
the progress bar moves on from `positionMs` at `positionAt` between polls.
Offline, the transport and voice controls are disabled and Queue edits still
work. Out of a voice channel, Previous, Play and Next are disabled and a line
says to pick a channel and press Join. A Player's `failure` shows under the title as "Playback failed: …"
(the failure budget of 2026-10-27; `failure` is the one field the Player gained since the Jukebox API (2026-10-08), and
just-a-bot's restated shapes do not list it yet). The Playlist is the library query filtered to `audio` and sorted with
`comparePlaylistOrder`; upload there is `UploadZone` with `audioOnly`, and
delete is the library delete behind a two-step confirm. Music tiles on the home
grid get "Add to Discord queue" in their More actions menu, Base UI's Menu since
the tile-menu fix (2026-10-27), so it works from the keyboard. The Dock stays local playback.

Since 2026-12-02 the Queue shows each entry's place ("1.", "2.", in tabular figures) and scrolls inside its card (22rem
at 1024 px and up, half the viewport below); the grid aligns its items to the top, so the bot card keeps its own height.
Moving an entry scrolls it into view. The Playlist has no intro line, scrolls at 60 percent of the viewport under its
filter, and covers in both lists load lazily. Neither list sets `overscroll-behavior`, so a list at its end hands the
scroll to the page.

## Why the bot showed offline (2026-12-02)

On 2026-12-02 the owner said the page showed "The bot is offline". Brief 32 looked into it read only. It used
vps-deploy's `status`, `history` and `logs` and read the code on both sides. Nothing was written on the box. Times below
are UTC, and the username the bot logs is redacted.

**The cause.** Atrium refuses the bot's sign-in, and the link stays off until the bot restarts. At each boot the link
sends the `JUKEBOX_ATRIUM_*` values from the box's `.env` to `POST /auth/login`. Atrium answers `401
invalid_credentials`. just-a-bot's `jukebox/atrium/session.ts` then keeps the failure for good, because `client.ts`
counts `JukeboxSignInFailed` as permanent. So the bot never takes the command cursor and never polls, and `last_seen_at`
stopped moving. A Player row exists, so a `jukebox` account linked at least once. No log the box still keeps says when.
The bot's log starts at 2026-11-24 17:52 and Atrium's at 2026-12-01 11:59, because a deploy that recreates a container
drops its log, and Caddy keeps no access log.

The evidence:

| When | Log | What it shows |
|---|---|---|
| 2026-11-24 17:52 to 19:19 | bot | `atrium did not answer /auth/login (The operation was aborted due to timeout)` and `atrium's login failed with 502`. Atrium was down from its 17:42 `server` deploy until the 19:19 one. |
| 2026-11-24 19:19:56 | bot | `Jukebox sign-in failed: atrium refused the sign-in for JUKEBOX_ATRIUM_USERNAME=<redacted> (401 invalid_credentials); check JUKEBOX_ATRIUM_USERNAME and JUKEBOX_ATRIUM_PASSWORD, then restart the bot`, then `Jukebox link stopped:` with the same text. |
| 2026-11-24 19:55 and 20:17, 11-28 15:04, 11-29 12:48, 12-01 12:28 | bot | The same two lines after every boot. |
| 2026-12-01 12:28:40.620 | Atrium | `POST /auth/login` answered 401, from the box's own address, 0.1 s before the bot's refusal line. |
| 2026-12-01 11:59 to 2026-12-02 11:30 | Atrium | Not one `/jukebox/bot/` request. The page's `GET /jukebox/players` got 200 192 times. |

The hypotheses, in the brief's order:

1. The container is down or looping. Ruled out. `status` shows it running for 23 hours on `609c737`, and the log shows
   clean boots only.
2. The link is off. Ruled out. The link starts and signs in with a username, and the "not configured" line never
   appears. A partial set of the three variables would stop the bot at boot.
3. A refused sign-in or a missing role. This is the cause, on the sign-in side. The role side is untested, not ruled
   out, because Atrium checks the role only on a signed-in request and the bot never gets that far.
4. Atrium is unreachable. Ruled out since 2026-11-24 19:19. The 401 comes from Atrium's own login route and shows in
   its log, reached through the public address. The hour and a half of timeouts and 502s before that only delayed the
   refusal.
5. Atrium marks a polling bot offline. Ruled out. There are no polls, so `touchAllPlayers` has nothing to stamp.

**What the logs can't split.** `invalid_credentials` is one answer for four states, on purpose, so nobody can probe for
accounts (`verifyCredentials` in the vendored library). The name may match no account. The account may have no local
password, as every account the D58 migration made starts without one. The password may be wrong, or the account may be
disabled. Only a read of the production database tells these apart, and this diagnosis ran no exec. The steps below work
for all four. Two leads point the same way. The name the bot sends is the owner's personal handle, not a bot name. And
this repo's status page and just-a-bot's both still list the bot's production account as an owner step. If that name
is the owner's own account, the right password would only move the failure to the role check. The bot routes take only a
`jukebox` account (D55), so the link would stop on `403 JUKEBOX_BOT_ONLY`. That is why the steps make a separate account.

Two more things are not the cause. The two refused sign-ins at 2026-12-02 08:20 came from another address and were
followed by Sign in with Ward, so they were a person at the login page. Atrium's image work of 2026-11-24 changed no
account code, and its ownership step kept the database in place. The first refusal on record is simply the first answer
Atrium gave after that day's outage.

**Where the fix went.** Only the owner can set these values, so there is no brief. The steps, from the vps-deploy
checkout unless one says otherwise:

1. Give the bot its own Atrium account. Run `node cli.ts exec atrium -- node apps/api/dist/scripts/seed-user.js` and
   answer three prompts. The username is a name that isn't your own account's, for example `jukebox-bot`. The role is
   `jukebox`. The password is a new one, and the prompt hides it. It prints `Created jukebox-bot (jukebox).` If it says
   the name already exists, run the same command with `--set-password` at the end. Its last line must say
   `Its role (jukebox)`. Any other role means that account isn't the bot's, so start again with another name.
2. On the laptop, in just-a-bot's `bots/discord/.env`, set `JUKEBOX_ATRIUM_USERNAME` and `JUKEBOX_ATRIUM_PASSWORD` to
   that username and password. Leave `JUKEBOX_ATRIUM_URL` as it is, since Atrium answers it. Edit the laptop's copy,
   because every just-a-bot `server` run copies it over the box's.
3. Run `node cli.ts just-a-bot server`. It pushes the file and rebuilds the image. On 2026-12-02 the next deploy carries
   a source commit, so it recreates the container, which reads the new file at boot. A changed `.env` on its own
   restarts nothing. The file is a bind mount read at boot, and the 2026-12-01 deploy, which had no source change, left
   the container running. If the bot's log shows no new `Logged in as` line, restart the bot with the line in
   vps-deploy's `docs/migration-notes.md`.
4. Check it. `node cli.ts logs just-a-bot --since 10m` shows `signed in to atrium as …` and
   `Jukebox link up; command cursor …`, and no `Jukebox sign-in failed`. `node cli.ts logs atrium --since 5m` shows
   `GET /jukebox/bot/commands` answered 200 at least every 30 seconds. The page then shows the Player online.

To learn when the bot last checked in, open `/atrium-api/jukebox/players` while signed in and read `lastSeenAt`.
