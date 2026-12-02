# Brief 32: Diagnose why the Jukebox says the bot is offline, and file the fix where it belongs

**Depends on:** nothing. It is the first Jukebox brief: run it before 33 and 34.

**Builder:** Opus.

**Before you start:** run `brief-board guide` (the repo's `CLAUDE.md` says so). Read just-a-bot's `CLAUDE.md` before
touching anything there.

## Context

On 2026-12-02 the owner said: "For jukebox, it says that the bot is offline. Can you investigate why?"

What "offline" means in the code:

- [JukeboxPage.tsx](../../../apps/web/src/jukebox/JukeboxPage.tsx) shows "The bot is offline" when a Player exists and
  its `online` is false. A different notice, "The bot hasn't checked in yet", shows when there is no Player at all. So
  **a Player row exists: the bot linked at least once, and something stopped it.** The question is what, and when.
- `online` is `last_seen_at` younger than 30 seconds (`isOnline` in
  [mapper.ts](../../../apps/api/src/features/jukebox/mapper.ts), `PLAYER_ONLINE_WINDOW_MS` in
  [jukebox.ts](../../../packages/shared/src/jukebox.ts)). The bot refreshes it with every long poll on
  `GET /jukebox/bot/commands` (`pollCommands` touches every Player before and after its 20-second wait, in
  [service.ts](../../../apps/api/src/features/jukebox/service.ts)), every status report and every advance. A Player row
  is created only by the bot's first status report.
- The bot is just-a-bot (another repo, read only for this brief). Its link to Atrium is
  `bots/discord/src/jukebox/link.ts` (`startJukeboxLink`) with `jukebox/atrium/session.ts` (signing in as its own
  Atrium user with the `jukebox` role), `request.ts`, `config.ts` and `env-rule.ts`. It runs as a container on the box,
  deployed by vps-deploy's `stacks/just-a-bot.ts`, which also pushes the bot's `.env`.

What the bot's code does on each path, with the log lines to look for:

| Path | What happens | Log line |
|---|---|---|
| No `JUKEBOX_*` variables | the link never starts | "Jukebox not configured (no JUKEBOX_* variables); the link is off" |
| Only some of the three | the bot stops at boot | "the Jukebox needs all three JUKEBOX_* variables or none; missing: …" |
| Sign-in refused (wrong user or password, no such Atrium user) | the link stops for good until the bot restarts | "Jukebox sign-in failed: atrium refused the sign-in for JUKEBOX_ATRIUM_USERNAME=…" |
| The Atrium user lacks the `jukebox` role | the link stops for good | "Jukebox link stopped: atrium refused the Bot account (…)" |
| Atrium unreachable (URL, DNS, TLS, the API prefix, Atrium down) | retries, 1 s doubling to 30 s | "atrium unreachable while …", "Jukebox link retrying in N s" |

The longest retry wait (30 s) equals the online window, so a link that keeps failing reads as offline most of the time.

## Hypotheses, in the order to test them

1. The bot's container is down, restarting in a loop, or was never redeployed after a failed rollout.
2. The link is off: the server's `.env` lacks the `JUKEBOX_*` variables (just-a-bot's `wiki/status.md` still lists
   putting them there as an owner step).
3. The link stopped for good after a refused sign-in or a missing role, for example after Atrium's accounts changed
   during its storage and non-root work (Atrium briefs 07 to 11, vps-deploy 47).
4. Atrium is unreachable from inside the bot's container.
5. The bot polls and Atrium still marks it offline: a bug in Atrium.

## Decisions

All settled. None of them is open.

- **Allowed**: reading the code of atrium, just-a-bot and vps-deploy; from the vps-deploy checkout, `node cli.ts status`,
  `node cli.ts logs just-a-bot --since 7d --tail 500`, `node cli.ts logs atrium --since 7d` (look for
  `/jukebox/bot/` requests and their status codes), `node cli.ts history just-a-bot`, `node cli.ts versions just-a-bot
  atrium`; read-only SSH log reads on the box if the CLI's logs fall short.
- **Forbidden**: `node cli.ts exec`, any deploy, restart, rollback or maintenance switch, any write on the box; opening,
  printing or editing just-a-bot's `.env` (the local copy holds production values, and so does the server's); running or
  registering the bot locally, `npm test` in just-a-bot, its `loadEnv` scripts; signing in to Atrium as the bot. Log
  output quoted in the corpus must hold no password, token or cookie.
- **The pass signal** for "fixed" is Atrium's log showing `GET /jukebox/bot/commands` answered 200 at least every 30
  seconds; the page then shows the Player online.
- **Where the fix goes**, by cause:
  - just-a-bot's code: a brief in just-a-bot's `corpus/briefs/todo/` (its next free number, its own shape) with its
    board ticket, committed there with only that corpus file;
  - the deploy (the stack, the `.env` push, the container's network): the same in vps-deploy;
  - Atrium's code: a brief here;
  - values only the owner can set (the server's `.env`, seeding the bot's Atrium user in production, a restart): no
    brief; the exact owner steps in this brief's outcome, phrased so the owner can run them without reading code.
  Each filed brief has no open question.
- **The record**: a dated section in [wiki/jukebox.md](../../wiki/jukebox.md), "Why the bot showed offline", with the
  evidence (redacted log lines and timestamps), the cause and where the fix went.

## Files you OWN

- `corpus/wiki/jukebox.md` (the new section), this brief's outcome, `corpus/log.md`
- the fix brief in the repo the cause points to, and that repo's `log.md` entry

## Files you must NOT touch

- Any code in any repo, just-a-bot's `.env` files, the box beyond reading logs.

## Steps

1. Read the bot's link code and Atrium's jukebox feature to confirm the table above against today's code.
2. `node cli.ts status` and `history`: is the bot's container running, since when, on which commit?
3. The bot's logs over the last week: which row of the table appears, and when it started.
4. Atrium's logs for `/jukebox/bot/` traffic: when did it stop, and with which status codes before that?
5. Name the cause with its evidence; if two hypotheses remain, say which log or code read would split them and do it.
6. Write the wiki section, file the fix brief (or the owner steps), add the log entry.

## Acceptance

- [ ] The cause is named with the log lines and code that show it, and the hypotheses ruled out are listed with why.
- [ ] The fix is filed in the right repo with its board ticket, or the owner steps are written out.
- [ ] Nothing was written on the box, and no secret appears in the corpus.
- [ ] `bash corpus/lint.sh` passes here (and in the repo that got the fix brief).

## Owner steps

- None for the diagnosis. The fix brief or the owner steps it produces name their own.

## Owner decisions

- Asked 2026-12-02 (owner): investigate why the Jukebox says the bot is offline. The read-only limits, the hypothesis
  order and where each kind of fix goes are the controller's calls.

## Outcome (2026-12-02)

Diagnosed read only. Nothing outside `corpus/` changed, and nothing was written on the box. The record is the section
"Why the bot showed offline (2026-12-02)" in [wiki/jukebox.md](../../wiki/jukebox.md).

- **Cause.** Atrium refuses the bot's sign-in. At every boot since at least 2026-11-24 19:19 UTC the bot's
  `POST /auth/login` gets `401 invalid_credentials`. The link keeps that failure until the bot restarts, so the bot
  never polls and the Player's `last_seen_at` stopped. That is hypothesis 3, the sign-in side. Hypotheses 1, 2, 4 and 5
  are ruled out, and the wiki section says why for each.
- **Open within the cause.** The 401 is one answer for four states: no such account, no local password, a wrong
  password, a disabled account. Only a production database read splits them, and this brief forbids exec. The name the
  bot sends is the owner's own handle rather than a bot name. Which account holds that name, and its role, is unread,
  so the fix makes a dedicated `jukebox` account. When the link last worked is in no retained log. The owner can read
  `lastSeenAt` from `/atrium-api/jukebox/players`.
- **Where the fix went.** Values only the owner can set, so no brief in any repo. The owner steps are below and in the
  wiki section.
- **Deviations.** The brief's `node cli.ts logs … --since 7d` fails, because docker rejects `7d`, so the logs were read
  with `--since 168h` and `--tail all`. The closeout also updates the Jukebox account line in `wiki/status.md`, which the
  brief's file list leaves out, because the build rules ask for it.

**Owner steps**, from the vps-deploy checkout unless one says otherwise:

1. `node cli.ts exec atrium -- node apps/api/dist/scripts/seed-user.js`. Answer a username that isn't your own
   account's (for example `jukebox-bot`), the role `jukebox` and a new password. If the name already exists, run it
   again with `--set-password` at the end and check that it prints `Its role (jukebox)`.
2. On the laptop, put that username and password in just-a-bot's `bots/discord/.env` as `JUKEBOX_ATRIUM_USERNAME` and
   `JUKEBOX_ATRIUM_PASSWORD`. Leave `JUKEBOX_ATRIUM_URL` as it is.
3. `node cli.ts just-a-bot server`. If the bot's log shows no new `Logged in as` line, restart the bot with the line
   in vps-deploy's `docs/migration-notes.md`.
4. `node cli.ts logs just-a-bot --since 10m` shows `Jukebox link up`. `node cli.ts logs atrium --since 5m` shows
   `GET /jukebox/bot/commands` answered 200 at least every 30 seconds. The page shows the Player online.
