# Brief 53: spotify-dl fetches Spotify links

**Blocked by:** the owner's own spotify-dl test: one sign-in and one track downloaded (step 1).

On 2026-12-21 the owner asked for spotify-dl by name, and its state that day (below) needs that test.

**Depends on:** brief 52 (the fetch, which refuses Spotify links until this brief).

**Builder:** Opus: a Rust build stage, a sign-in that needs a browser once, and credentials that outlive deploys.

**Before you start:** run `brief-board guide`.

Filed 2026-12-21 ([D65](../../wiki/decisions.md)).

## Context

Spotify links get their own fetcher: spotify-dl writes a track, an album or a playlist into brief 51's inbox as
MP3s, signed in once with a Premium account. Until then brief 52 refuses Spotify links.

[spotify-dl](https://github.com/GuillemCastro/spotify-dl) (MIT, Rust) downloads straight from Spotify's servers
through librespot 0.6.0. Read and tried on 2026-12-21:

- Its README: "Important: A Spotify Premium account is required" and "Usage of this software may infringe Spotify's
  terms of service or your local legislation". It decrypts Spotify's protected stream; a ban would fall on the
  account used.
- The last commit is 2025-07-12 (v0.9.2, `83c3433`). Open issues report downloads failing (#66, 2026-05-27, "Unable
  to download any music"; #69, 2026-09-20, "Failed Downloads", with a "Same issue" on 2026-09-29), with no reply from
  the maintainer. A user's fork, `dcordonu/spotify-dl` branch `feature/adapt-to-librespot-core-changes`, is offered
  in #66, untested here.
- The release binary needs glibc 2.38. It doesn't start in this image (Debian 12, 2.36).
- Built from source on Debian 12 (`rust:1-bookworm`, `cargo build --release --locked --features mp3` at v0.9.2): 2
  min 32 s, a 12 MB binary that needs only libc. MP3 output exists only with the `mp3` feature; FLAC is the default.
  The source stream is 320 kbps.
- Sign-in has no password flags. The first run prints Spotify's sign-in address, waits for the browser's redirect to
  `http://127.0.0.1:8898/login`, then keeps the credentials in `~/.spotify-dl/`.
- It takes Spotify URIs or URLs only (tracks, albums, playlists, podcasts), with `-d` for the folder, `-f` for the
  format and `-t` for parallel downloads. No name search.

## Decisions

All settled. None is open.

1. **The owner's test comes first.** The controller builds a binary that runs where the owner has a browser (a
   static musl build if the Debian 12 build doesn't start there), outside the repo. The owner signs in and fetches
   one track with `-f mp3`. A second run, from a copy of the credentials folder under another `HOME`, must fetch
   without signing in again, since decision 3 relies on that copy. If it fails, this brief moves to `superseded/`
   with the error, and Spotify links keep brief 52's refusal.
2. **The image:** a build stage `FROM rust:1-bookworm` installs spotify-dl at `83c3433` with
   `cargo install --locked --features mp3`. Only the binary is copied into the prod stage, as
   `/usr/local/bin/spotify-dl`.
3. **Credentials:** a fetch runs spotify-dl with `HOME` set to `<data dir>/spotify-dl/`, so the cache lives in the
   data root and survives deploys. The owner copies their `~/.spotify-dl/` there once. spotify-dl rewrites that
   cache on each run, and the app runs as uid 1000, while a folder copied in from outside the container may belong to
   another user: the docs give a copy command that leaves it owned by uid 1000 (for example `docker compose cp`
   followed by a `chown` through `exec -u 0`), and a fetch whose cache folder isn't writable fails with a message
   that says so. No credential goes into the repo, the corpus or a message.
4. **Which links:** `open.spotify.com/{track,album,playlist}/<id>` and `spotify:{track,album,playlist}:<id>`. Podcasts
   are refused. A fetch runs `spotify-dl -f mp3 -t 1 -d <inbox>/.incoming/<job id> <link>`; the link is checked
   against those shapes first and passed as one argument, with no shell. Every MP3 it wrote moves to the inbox's top
   level when it ends.
5. **Timeout:** 30 minutes per fetch, since an album or a playlist is many tracks.

## Files you OWN

- `infrastructure/Dockerfile` (the build stage and the copy)
- `apps/api/src/features/music-fetch/` (the Spotify branch)
- `apps/api/test/` (its tests, with a fake spotify-dl)
- `docs/` (the sign-in and the credentials copy), `corpus/wiki/music-fetch.md`, `corpus/log.md`

## Files you must NOT touch

- `apps/web/`, the inbox code, other features, vps-deploy, the owner's credentials

## Acceptance

- [ ] Step 1 passed with the owner; the outcome note says which build ran and what it fetched (no account details).
- [ ] `npm run check` passes, with tests for the link shapes, the refusal of podcasts and other hosts, and a fake
      spotify-dl that writes two MP3s that both reach the inbox.
- [ ] `bash corpus/lint.sh` passes.

## Owner steps

- Step 1, with the controller.
- Copy the credentials folder into the data root's `spotify-dl/` with the command the docs give, then
  `node cli.ts atrium server`.

## Owner decisions

- 2026-12-21, owner: "a service that uses spotify-dl and youtube-dl", built in Atrium.
