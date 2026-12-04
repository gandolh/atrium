---
summary: Research for brief 34 (2026-12-04) on the owner's idea of a light browser embedded on imbatranimOS's pattern (a Linux app on the server, its sound streamed to a tab) to play the Jukebox's music. Reading picked (a second way to play when the bot is offline). One MP3 traced through the pattern against a plain audio element, what the OS's Wayland host and sound server would give and the library-style cut, each option's memory, disk at the OS's Nix pin, CPU and upkeep, and the fit on the box. Verdict, one listener would fit inside the OS's 1 GiB cap and no more, as part of Atrium it would be a new container, and either way a tab can play the file itself; nothing filed, one owner question on atrium-34. Read before proposing server-side playback or a browser on the box.
updated: 2026-12-04
---

# Research: a light embedded browser for the Jukebox's music

The owner asked on 2026-12-02, the day the Jukebox showed the bot offline: "Also can we use somehow the imbatranimOS or
it's pattern to embed a browser (like we do with firefox, but something less resource intensive, which can be used to
play the music?" This page answers
[brief 34](../briefs/done/34-research-a-light-embedded-browser-for-the-jukebox.md). Sources were read on 2026-12-04.
Nothing was installed, built or run, and nothing on the box changed. Other repos are named by name; their files are
read only.

## The answer

- **Can it play the music?** Yes, but only into the one tab that holds the OS session, after the box decodes the MP3
  and encodes it again as Opus. That tab could have played the MP3 itself. Servo's closure at the pin holds no sound library, and WPE
  WebKit isn't in Nix's binary cache.
- **Does it fit the box?** One listener does, as a Linux app inside the OS's existing 1 GiB cap: WebKitGTK is about
  0.4 GiB (estimated) and 1.2 GiB of disk. A second listener, or Firefox beside it, doesn't. As part of Atrium it would
  be a new container, which the box's rules turn down. Either way it gives a tab nothing the tab can't do itself.
- **What to do.** Build no browser. Bring the bot back with brief 32's owner steps. Whether the Jukebox page should play
  in your own browser is a question on atrium-34. No brief is filed.

## The reading

| Reading | Against the rules | Verdict |
|---|---|---|
| A fallback player while the bot is offline | Nothing, as long as it plays Atrium's library | **Picked.** The question came with the offline report on the same day, and "which can be used to play the music" names the Jukebox's music |
| A shared listening stream outside Discord | Nothing, but someone has to drive the Player besides the bot ([D57](decisions.md)) | The same mechanism as the pick. The OS's sound goes to one tab, so it isn't shared |
| Playing web sources (YouTube and the like) | just-a-bot's `corpus/wiki/decisions-music.md` drops them for good | The one reading where a browser earns its place. It needs the owner to reopen that call |
| Embedding other apps in Atrium, as the OS embeds Firefox | None, but it isn't about music | Out of this brief. Each viewer would cost 0.5 GiB on the box |
| A browser that plays into Discord through its web client | Discord's Community Guidelines, rule 14: "Do not use self-bots or user-bots" | Rejected. It would also need a microphone, and the OS's sound server has no source (`PROTOCOL.md`, "Sound") |

## One MP3 through the pattern

A browser runs in the OS container as a Linux app and shows its window in an OS desktop tab. To play a Track:

1. The server-side browser opens Atrium, signed in with a cookie in its own profile, and its audio element asks
   `GET /library/:id/file`. The visitor's tab would send the same request.
2. The browser decodes the MP3 to samples and hands them to libpulse. The backend points `PULSE_SERVER` at that tab's
   session socket (imbatranimOS `apps/wayland-host/PROTOCOL.md:321-325`).
3. The Wayland host mixes the session's streams every 10 ms and encodes each 20 ms as Opus at 128 kbit/s
   (`src/sound/mod.rs:14`). That is a decode and a new encode on the box, which D59's reason ("live transcoding would
   eat a small shared VPS's CPU") speaks against even without ffmpeg.
4. The packets go over the control socket to the backend, then over that session's `/api/wayland` socket, dropped while
   it holds over 1 MiB (`PROTOCOL.md:436`). The browser's window still streams as pictures to the same tab.
5. The tab decodes Opus with WebCodecs and plays it through Web Audio after the first press in the desktop
   (`apps/core/src/modules/linux-windows/sound.ts:9`).

The session belongs to that tab. It outlives a closed socket by 30 s, then its apps get SIGTERM (`PROTOCOL.md:462`), so
the music stops when the tab closes, and nobody else hears it.

The plain way is step 1 alone. Atrium's API already sends the file with `Accept-Ranges: bytes`
([routes.ts](../../apps/api/src/features/library/routes.ts)), and the Dock plays it with an audio element
([PlaybackHost.tsx](../../apps/web/src/player/PlaybackHost.tsx)). The visitor's device decodes, and the box only sends
bytes. Read literally, D59 binds Atrium alone. just-a-bot already runs ffmpeg in its own container, MP3 to Ogg Opus
(`bots/discord/src/jukebox/buffer.ts`).

## What the OS's code would give

| Part | Size (lines, read at imbatranimOS `ce1415f7`) | How tied to the OS |
|---|---|---|
| The Wayland host (`apps/wayland-host`, Rust, smithay 0.7.0 patched in `vendor/`) | 8,718 in `src/`, of which the session model 2,119 and the frame encoder 1,410 | A browser needs a display, so a browser reuse takes all of it. Its own Docker build stage (cmake for libopus) |
| The sound server (`src/sound/`: `mod.rs`, `pulse.rs`, `stream.rs`) | 1,361 | Loose. It imports only `std` and the crates `pulseaudio` 0.3.2 and `opus` 0.4.0. Its wiring is in `src/main.rs` (`listen_for_sound` at 98, `add_sound_client` at 308, `ensure_sound_clock` at 359) on smithay's event loop |
| The backend relay (`apps/backend/src/modules/wayland/`) | about 1,300 | Tight. NestJS, the OS's sign-in, its session ids, the 30 s grace |
| The tab's player (`apps/core/src/modules/linux-windows/sound.ts`) | 241 | Loose. Parses kind-3 messages, schedules packets ahead of the audio clock |
| The apps themselves | none | Nix in the OS image, the pin, Settings → Linux apps |

**A library-style cut** would be `src/sound/` as a crate of its own with a small entry point: a binary that listens on
a PulseAudio socket and writes numbered Opus packets to stdout, plus `sound.ts` as its tab-side player. It is the one
part that lifts out cleanly. Atrium has no use for it, because nothing on Atrium's side makes sound on the server. The
host is `AGPL-3.0-only` (`apps/wayland-host/Cargo.toml:5`), and a copy into a libraries repo carries that licence as
written.

## The options

Disk is each package's whole closure for x86_64 at the OS's pin (`nixos-26.05.13446.7dcdd87373d7`), summed from
`cache.nixos.org` narinfo files the way the OS's research did: download and unpacked, in MiB. The method holds: Firefox
without its onnxruntime reference sums to 431 / 1,353, near the OS's 446 / 1,402. Inside the OS's `/nix`
volume, parts shared with the base profile or other apps count once, so these are upper bounds.

| Option | Memory while playing | Disk at the pin | CPU | Upkeep |
|---|---|---|---|---|
| Firefox 159 under the host | 547 MiB PSS idle, 590 MiB anon; the container at 621 MiB playing a 480p WebM under the cap (OS, measured 2026-11-05 and 11-06) | 1.4 GiB in `/nix` measured by the OS on 2026-11-03. `firefox-unwrapped` also references onnxruntime 1.24.4, built against ROCm's MIGraphX, which adds 3,619 / 7,837 for 4,050 / 9,190 in all. Why the OS's install came out smaller isn't explained here; that is the OS's to check | About 42 to 45% of a core with video. Audio alone not measured | Already in the OS. Moves with the pin |
| Chromium 156 under the host (Ozone on Wayland, not headless) | No published figure for audio found. One idle comparison, Playwright on 2025-06-06, puts Chromium at 85% of Firefox, so about 0.45 GiB | 577 / 1,804 | Not measured | nixpkgs, moves with the pin |
| WebKitGTK 2.54.1 (luakit 2.4.0, or Epiphany 50.6), GStreamer for sound | No published figure for audio found. The same comparison puts WebKit at 71% of Firefox, so about 0.4 GiB. A cog report saw its processes grow about 25 MB an hour | luakit 414 / 1,239, Epiphany 440 / 1,327 (mpg123 and pulse inside) | Not measured | nixpkgs, moves with the pin |
| WPE WebKit with cog | Embedded reports only | Not in the cache. The pin's build list has `libwpe` and `wpebackend-fdo`, not `wpewebkit` or Igalia's cog, and the OS installs from the cache alone (`max-jobs = 0`) | Not measured | A source build on the box, every update |
| Servo 0.7.0 | None found | 84 / 264 | Not measured | Its Nix closure holds no GStreamer, PulseAudio or ALSA library. Servo 0.0.5 (2026-02-28) played only OGG in an audio element. Pre-1.0 |
| Icecast 2.5.0 with ezstream 1.0.2 as source (MP3 passthrough, no encoding) | Icecast's 2005 load test: about 10.6 MB VSZ at rest, flat as listeners join | 23 / 69 and 20 / 63 | Small per listener in that test | A new container and a public mount, plus a way to follow the Player |
| Liquidsoap 2.4.4 | Not looked up | 929 / 2,917 | Not measured | A new container, too big on disk alone |
| Atrium's API pacing the current Track's MP3 to listeners | A file stream per listener in the 134 MiB API | 0 | Copying bytes | Code in Atrium. Needs Atrium to drive the Player without the bot (D57) |
| The tab plays Atrium's file | 0 on the box | 0 | 0 on the box | Code in Atrium's web app only |
| The bot (today's speaker) | 69.7 MiB (status, 2026-12-04) | Already there | Not measured | Its sign-in is fixed by owner steps |

## The fit

What `node cli.ts status` showed on 2026-12-04: 15 running containers, 1,168 MiB together, 7 APIs asleep, and
imbatranimOS at 85 MiB of its 1 GiB cap. The status shows no host totals, and today's host memory and disk were not
read. The dated figures from vps-deploy's log: 3,819 MB of memory with about 2.4 to 2.5 GB available after the
2026-11-05 reboot, and a 38 GB disk at 45% used after the 2026-11-24 clean-up. That clean-up took Grafana off the box,
at 1.95 GB of image, a 486 MB volume and about 250 MiB of memory.

The best browser option is WebKitGTK through luakit. It would sit inside the OS's cap at about 0.4 GiB per listener,
plus 1.2 GiB in `/nix` on the same disk. The cap is sized for one Firefox playing video. A second listener, or Firefox
open beside it, reaches the cap, and the kernel kills Linux apps first. A browser outside the OS would be a new
container, which the box's rules turn down (reduce memory, add no services). It does sleep. A Linux app freezes under
the cover screen and stops 30 s after its tab closes. But the listener would open the OS desktop, sign in to it, start
the browser, and sign in to Atrium inside it. That is a worse Dock that costs the box 0.4 GiB.

The no-browser path costs nothing on the box. The tab fetches the file from the API that already runs.

## Recommendation

1. **No embedded browser.** Firefox measures 547 MiB PSS, the lighter engines are estimated at 0.4 GiB or more, and each
   plays to a tab that can play the file itself. Inside the OS's cap only one listener fits.
2. **Bring the bot back first.** The cause was Atrium refusing the bot's sign-in, and the fix is brief 32's owner steps
   ([jukebox.md](jukebox.md), "Why the bot showed offline"). `node cli.ts history just-a-bot` shows a redeploy on
   2026-12-03. This brief reads no logs, so whether the link is up now is unverified.
3. **If music outside Discord is wanted, the tab plays it.** There are two shapes, and the owner picks:
   - *Listen along.* The Jukebox page plays the current Track from `positionMs` at `positionAt`, while the bot plays.
     It only reads the Player, so D57 stands. It does nothing while the bot is offline.
   - *Play here.* While the bot is offline, the page plays the Queue and the Playlist in this browser and moves the
     Player itself. Today only the bot's `advance` moves a Track on at its end (`service.ts`), so this makes the tab a
     second speaker and reopens D57. The Dock holds one item and no queue (`playback-store.ts`).

   The question is on atrium-34. A yes becomes an Atrium brief.

## Rejected, and what would change the call

- **Firefox, Chromium and WebKitGTK under the host.** 0.4 to 0.6 GiB per listener, 1.2 to 1.8 GiB of disk, a transcode
  on the box, and one listener per OS session.
- **WPE WebKit and cog.** Not in the cache, and the OS won't build on the box.
- **Servo.** No sound library in its Nix closure, and pre-1.0.
- **Icecast with ezstream, or Liquidsoap.** A new service and a public mount. Liquidsoap alone is 0.9 GB to download.
- **A radio route in Atrium's API.** It fits the box, but it needs the same D57 change as Play here, and it serves
  several listeners at once, which nobody asked for.
- **The OS's sound server as a library now.** It lifts out cleanly, but no repo needs it outside the OS.

What would change the call: the owner reopening third-party sources (then a browser earns its place, but at 0.4 GiB or
more per listener it waits for a stronger machine), a stronger machine, or a yes to the question above.

## Sources

Read 2026-12-04 unless dated otherwise.

- imbatranimOS, read only: `corpus/wiki/decisions-linux-apps-built.md` ("The Wayland host is each session's sound
  server"), `research-native-apps-via-wayland-measured.md`, `research-native-apps-via-wayland.md`,
  `status-linux-apps-layer.md`, `infrastructure/README.md` ("the container cap"), `infrastructure/nix/nix.conf`,
  `apps/wayland-host/PROTOCOL.md`, `Cargo.toml` and `src/`.
- just-a-bot, read only: `corpus/wiki/decisions-music.md`, `corpus/wiki/jukebox.md`.
- vps-deploy: `node cli.ts status` and `node cli.ts history just-a-bot`; `corpus/wiki/memory-on-the-box.md`,
  `grafana-size-spike.md`, `corpus/log.md` (2026-11-05 memory, 2026-11-24 disk).
- Nix: the pin's `store-paths.xz` on releases.nixos.org and narinfo files on cache.nixos.org.
- [Playwright browser footprint](https://datawookie.dev/blog/2025/06/playwright-browser-footprint/) (2025-06-06).
- [cog issue 65](https://github.com/igalia/cog/issues/65) (2018-10-11) and
  [WPE's architecture page](https://wpewebkit.org/about/architecture.html).
- [Servo, January 2026](https://servo.org/blog/2026/02/28/january-in-servo/) (Servo 0.0.5).
- [Icecast load test 2](https://icecast.org/loadtest/2/) (2005-11-12) and
  [Icecast 2.5.0](https://icecast.org/news/icecast-release-2_5_0/) (2025-12-31).
- [Discord Community Guidelines](https://discord.com/terms/guidelines), rule 14 (effective 2025-09-29).
