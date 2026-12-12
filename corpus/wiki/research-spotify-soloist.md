---
summary: Research (2026-12-12) on the owner's ask to "connect with Spotify" and play Spotify through the Jukebox, starting from Spotify Soloist. Soloist is a headless Spotify Connect speaker that plays out of its host's sound card, with a local WebSocket for control; it has no stream output, no OAuth and no search. Spotify's Developer Policy forbids playing one source to several listeners, so Spotify can't go through the Discord bot. Three allowed shapes are compared (Soloist as a speaker on the box with the Jukebox page as its remote, the Web Playback SDK in each person's tab, a Web API remote for each person's own device), with Premium, user caps, branding rules, the box's audio facts and the unknowns a spike must settle. The owner dropped the idea on 2026-12-12 and kept this page. Read before adding any Spotify feature or a second music source to the Jukebox.
updated: 2026-12-12
---

# Research: Spotify through the Jukebox

The owner asked on 2026-12-12: "Can you research how to integrate
https://developer.spotify.com/documentation/soloist to atrium so that we can do something like connect with spotify and
then play music from spotify through the jukebox?" Sources were read on 2026-12-12 and are listed at the end. Nothing
was installed or run. The box was only read: its CPU and sound hardware.

## Outcome

The owner dropped the idea on 2026-12-12, because the point was Discord, and asked to keep this page. No brief is
filed. If it comes back, shape A below is the one that uses Soloist and fits the Jukebox's shared remote.

## The answer

- **Not through Discord.** Spotify's Developer Policy III.4 says you "can't create an application which plays content
  from a single source to several simultaneous listeners". A voice channel is exactly that. Soloist also has no way to
  hand its audio to another program: it plays to the host's sound output and nothing else. Getting it into the bot
  would mean capturing that output, which the Developer Terms also rule out (IV.2.2(c), stream ripping).
- **Soloist fits a different shape.** It's a Spotify speaker. On the box, with a speaker plugged into its audio jack,
  it would play Spotify in that room, and the Jukebox page could be its remote. The box has the hardware for it (below).
- **"Connect with Spotify" as a button only exists in the browser shapes.** Soloist has no sign-in flow: someone
  picks it once in their Spotify app, on the same home network, and it remembers that account.
- **Every allowed shape needs Spotify Premium.** For Soloist, only the account that makes its key needs it. For the
  browser shapes, the app's owner and every listener need it.

## What Soloist is

Spotify launched it on 2026-08-13 as "a new Spotify Connect terminal client for headless and DIY setups". The blog
names the case: "a Raspberry Pi wired into the living room stereo, a home server feeding a multi-room setup".

- **Builds:** Linux x86_64, ARMv8 and ARMv7, Apple Silicon Mac, Windows x86_64. They come straight from Spotify's
  download page. "Do not redistribute Spotify Soloist archives or binaries directly." "Spotify Soloist builds expire 90
  days after their build date": an expired build exits with code 10, so it needs a regular update.
- **Key:** each person makes their own key on the Spotify for Developers dashboard. "The Spotify account that creates
  the Spotify Soloist API key must have Premium." Keys never go into client-side pages.
- **Listeners:** "once it's running both Free and Premium users can connect" (the blog). What a Free account may do on
  it (skip, pick a track, queue) isn't written anywhere. Policy IV.1 limits streaming through the Spotify Platform to
  Premium subscribers, but Soloist is Spotify's own client, so that may not apply to it.
- **Sign-in:** "Spotify Soloist does not open a browser or ask for a username and password. It logs in through Spotify
  Connect." Someone opens the Spotify app on the same local network and picks the device. The session is kept in its
  data directory, and `--pair` replaces it. The docs give no other way to pair: no code, no QR, nothing remote.
- **Sound:** "By default, it uses the system's default audio output." On Linux it uses PipeWire, or PulseAudio when
  there is no PipeWire. `--pipewire-device` picks a PipeWire node. There's no file, pipe or stdout output.
- **Control:** `--ws ADDR:PORT` opens a local WebSocket. It "has no built-in client authentication, authorization,
  TLS, Origin validation, CSRF protection". Commands: `get_state`, `get_queue`, `play` (a track, album, playlist or
  episode URI), `pause`, `skip_next`, `skip_prev`, `seek`, `set_volume`, `set_shuffle`, `set_repeat_context`,
  `set_repeat_track`, `add_to_queue` (track URIs only), `activate`, `deactivate`. Events: `auth_state`,
  `playback_state`, `track_changed`, `queue_changed` and more. A track event carries the URI, title, artists, album,
  cover URLs in four sizes and the duration: enough for the attribution the policy asks for. `auth_state` has
  `logged_in`, `is_active` and `device_name`, but doesn't say which account is paired.
- **No search, no catalog.** Search needs the Web API.

## Why not through Discord

| Way | What stops it |
|---|---|
| Soloist on the box, its output captured into the bot's voice connection | Policy III.4 (one source, several listeners); Terms IV.2.2(c) (capturing); the Web Playback SDK reference: "Spotify content may not be broadcasted". Soloist has no output to capture short of a fake sound device |
| Spotify mixed into the Atrium Queue between library Tracks | Policy III.7: no device may "segue, mix, re-mix, or overlap any Spotify Content with any other audio content". Into Discord it fails III.4 too |
| Discord's own Spotify listen-along | Not ours to build. Each person needs Premium, and it doesn't touch the bot |

just-a-bot dropped third-party music sources for good on 2026-10-07 (its `corpus/wiki/decisions-music.md`). This
page doesn't reopen that: Spotify stays out of the bot.

## The three allowed shapes

| | A. Soloist on the box | B. Web Playback SDK in the tab | C. Web API remote |
|---|---|---|---|
| Where it plays | A speaker plugged into the box | The browser tab that has the Jukebox page open | Whatever Spotify device each person picks (phone, desktop, a Soloist) |
| "Connect with Spotify" | No. The owner pairs it once from the Spotify app | Yes, a sign-in per person | Yes, a sign-in per person |
| Premium | The key's account only | Every listener and the app's owner | Every person who controls playback, and the app's owner |
| User cap | None on Soloist. Search through the Web API needs the owner's Personal-tier app | The owner plus five people added by email | The owner plus five people added by email |
| What Atrium builds | A remote on the Jukebox page over Soloist's WebSocket; search through the Web API | A player in the page (`https://sdk.scdn.co/spotify-player.js`), an OAuth flow, tokens per account | An OAuth flow, tokens per account, the player endpoints |
| What the box needs | A sound server, Soloist kept up to date, a speaker | Nothing | Nothing |
| What it adds over the Spotify app | A shared remote in the house, next to the library's music | Little: it's the Spotify app inside a tab | Little: it's the Spotify app's remote inside a tab |

Shape A is the only one that uses Soloist, and the only one where several people in the house steer one player, as the
Jukebox does for Discord. Without Atrium, anyone's Spotify app can already play to a Soloist on the network, and
Spotify's Jam lets several people queue. So what Atrium adds is one remote for everyone, on the page they already use,
without opening the Spotify app.

## Shape A in detail

**The box.** It's x86_64, so the Linux x86_64 build fits. It has an onboard Intel HDA sound card with analog and HDMI
outputs. No sound server is installed: no PipeWire, no PulseAudio, no `aplay`. No mDNS daemon runs either. That was
read as the login account. The services account, which runs every container, wasn't checked. Whether a speaker is or
can be plugged in is the owner's to say.

**What it takes on the box.** A sound server for the account that runs Soloist, Soloist itself downloaded from
Spotify's page on the box (never baked into an image anyone else gets), its key in the box's secrets, and an update
before each build turns 90 days old. That's vps-deploy's work, not Atrium's.

**Reaching the socket.** The WebSocket has no authentication, so only Atrium may reach it, and never through the tunnel
or Caddy. Atrium runs in the services account's rootless Docker, and its port is bound to the host's loopback
(`infrastructure/docker-compose.yml`). Under rootless Docker a container's loopback isn't the host's. Whether Atrium
reaches a host-side socket, or Soloist runs as a second container on Atrium's compose network, is a spike step, not
a known.

**Pairing.** It needs the Spotify app on the same home network to find the device. It's untested whether that works
from the box's setup (rootless, no mDNS daemon) or from a container network. Also a spike step.

**Search.** Atrium would call the Web API's search with an app-only token (the Client Credentials flow: "search,
artist, album and track metadata"; the token lasts an hour, with no refresh token). The app sits on the Personal tier:
"The app owner needs Spotify Premium." Since February 2026 search returns at most 10 results per call. No page says
whether app-only calls on the Personal tier have any further limit, so the spike tries it.

**Branding the page must carry.** The full Spotify logo next to Spotify metadata. A link back to Spotify for each track,
labelled "OPEN SPOTIFY", "PLAY ON SPOTIFY" or "LISTEN ON SPOTIFY". Cover art as Spotify sends it: no overlays, no
blur, no controls on top, 4 px or 8 px corners. Titles exactly as sent; truncating is allowed. During playback, show
the cover, the metadata and the attribution (Policy II.5). The progress bar is for information only.

**What stays apart.** Spotify keeps its own queue (`add_to_queue`). It never goes into a Player's Queue, and library
Tracks never play on the Soloist between Spotify songs (III.7).

## What Atrium's own model would have to change

[D56](decisions.md) and the glossary say "The Jukebox plays only Tracks. It has no other music source", and a Player is
one Discord guild. A Soloist speaker is neither: it's a device with its own queue, run by Spotify. So shape A needs a
new decision and a new glossary term rather than a Spotify row in `jukebox_players`. The page would show the speaker
next to the guild Players, with its own controls.

## Unknowns a spike settles first

1. Soloist on the box plays through the jack under the services account, with the sound server chosen.
2. The Spotify app finds and pairs it on the home network as set up there.
3. Atrium's container reaches the WebSocket, and nothing outside the box does.
4. App-only search works on a Personal-tier app.
5. Whether a Free account can skip and queue on it, if anyone in the house is on Free.

## Sources

- Soloist docs, read 2026-12-12: [overview](https://developer.spotify.com/documentation/soloist),
  [authentication](https://developer.spotify.com/documentation/soloist/concepts/authentication),
  [command line](https://developer.spotify.com/documentation/soloist/reference/command-line),
  [WebSocket API](https://developer.spotify.com/documentation/soloist/reference/websocket-api),
  [downloads and updates](https://developer.spotify.com/documentation/soloist/reference/downloads-and-updates),
  [launch post](https://developer.spotify.com/blog/2026-08-13-introducing-spotify-soloist).
- [Spotify Developer Policy](https://developer.spotify.com/policy), effective 2027-01-07 (the version online on
  2026-12-12): III.4, III.7, III.10, IV.1, II.4, II.5.
- [Spotify Developer Terms](https://developer.spotify.com/terms), updated 2026-12-08: IV.2.2(c), IV.3, V.8 (a way to
  disconnect, and data deleted within five days), V.12 (a privacy policy before sign-up). The last half of the page was
  read only as a summary.
- [Access tiers](https://developer.spotify.com/documentation/web-api/concepts/access-tiers),
  [user management](https://developer.spotify.com/documentation/web-api/concepts/user-management),
  [Client Credentials flow](https://developer.spotify.com/documentation/web-api/tutorials/client-credentials-flow),
  [February 2026 changes](https://developer.spotify.com/documentation/web-api/tutorials/february-2026-migration-guide).
- [Web Playback SDK](https://developer.spotify.com/documentation/web-playback-sdk) and its reference: Premium per
  listener, EME in the browser, iOS needs a tap before playback starts.
- [Design guidelines](https://developer.spotify.com/documentation/design).
