# Brief 34: Research: could a light embedded browser, on imbatranimOS's pattern, play the Jukebox's music, and does it fit the box

**Depends on:** 32 (know why the bot was offline before weighing a second way to play).

**Builder:** Opus.

**Before you start:** run `brief-board guide` (the repo's `CLAUDE.md` says so).

## Context

On 2026-12-02 the owner asked: "Also can we use somehow the imbatranimOS or it's pattern to embed a browser (like we do
with firefox, but something less resource intensive, which can be used to play the music? If there is code to take from
imbatranimOS, maybe we can write it in a library style. I might create a libraries repo where we put raw-source of the
new ones and compilled + link for ward source code."

What exists:

- **imbatranimOS's pattern** (another repo, read only): Linux apps such as Firefox run headless on the server under the
  OS's own Wayland host, which streams their windows to a browser tab (JPEG, or VP8 for a playing video) and takes
  input back. Since 2026-11-06 the host is also each session's sound server, speaking PulseAudio's protocol itself
  (`corpus/wiki/decisions-linux-apps-built.md`). Measured on 2026-11-06: Firefox costs 547 MiB PSS per streamed app,
  xterm 20 MiB (`corpus/wiki/research-native-apps-via-wayland-measured.md`); see also
  `research-native-apps-via-wayland.md` and `status-linux-apps-layer.md` there.
- **Where music plays today**: Atrium's own player dock plays a track in the visitor's browser; the Discord bot
  (just-a-bot) plays the library into a voice channel, steered from the Jukebox page.
- **Rules that bound the answer**: just-a-bot's `corpus/wiki/decisions-music.md` drops third-party sources (YouTube,
  yt-dlp, SoundCloud) for good and makes Atrium's library the bot's only source; Atrium's D59 keeps ffmpeg out
  ([decisions.md](../../wiki/decisions.md)); the box gets no extra storage, and app memory use should go down, not up.
- **The "libraries repo" is the owner's maybe.** No brief creates a repo.

## What to find out

1. **What the browser would be for.** The owner's words fit several readings; weigh each against the rules above and
   pick the one most likely meant, with the reason: a fallback player while the bot is offline; a shared listening
   stream outside Discord; playing web sources (which `decisions-music.md` forbids unless the owner reopens it);
   embedding other apps in Atrium the way the OS embeds Firefox. If no reading survives the rules, say so.
2. **What the OS's code would give**: which parts (the Wayland host, the frame stream, the sound server, the client
   tab) a reuse would take, how tied they are to the OS (Rust host, Nix, the session model), and what a "library-style"
   cut would look like (a self-contained folder with its own entry point).
3. **Lighter options**, each with memory while playing, image and disk size, CPU, and upkeep: a headless Chromium or
   WPE WebKit (`cog`) under the same host, Servo, and the no-browser paths (the API streaming audio it already serves,
   a plain MP3 mount without transcoding, the bot itself). Use published numbers and the OS's own measurements; no new
   installs on the laptop or the box.
4. **The fit**: for the best option, the extra memory and disk on the box against today's headroom (vps-deploy's
   `node cli.ts status` shows memory per part; read only), and whether it can sleep when nobody listens.

Search terms: "WPE WebKit cog memory usage", "headless chromium audio capture pulseaudio", "servo embedding audio",
"icecast mp3 passthrough node", "web audio shared listening stream".

## Decisions

All settled. None of them is open.

- **Output page**: `corpus/wiki/research-embedded-browser.md`, under the corpus page-size limit, with `summary:` and
  `updated:` frontmatter: the reading chosen, what the OS's code offers, the options table, the fit, the recommendation
  and what was rejected.
- **Follow-up briefs only if something fits**: each in the repo where its code would live (Atrium, just-a-bot,
  imbatranimOS or vps-deploy), its next free number, its board ticket, no open question, and any reusable part written
  library-style as above. If nothing fits, no brief is filed and the outcome says what would have to change (for
  example the owner reopening third-party sources, or a stronger machine).
- **No code changes, no installs, no writes on the box.**

## Files you OWN

- `corpus/wiki/research-embedded-browser.md`, this brief's outcome, `corpus/log.md`, and any follow-up brief it files
  (with that repo's log entry)

## Files you must NOT touch

- Any code in any repo, the box beyond read-only status.

## Steps

1. Read the OS pages named above and the parts of its host they describe; read `decisions-music.md` and D59.
2. Settle the reading, then research the options and the fit.
3. Write the page; file the follow-ups or write why none.

## Acceptance

- [ ] The page names the reading with its reason and gives each option's memory, disk and upkeep with sources.
- [ ] The recommendation respects `decisions-music.md`, D59 and the box's budget, or says plainly which of them it
      would need the owner to reopen.
- [ ] Follow-up briefs (if any) have tickets and no open question.
- [ ] `bash corpus/lint.sh` passes.

## Owner steps

- None: research only.

## Owner decisions

- Asked 2026-12-02 (owner): an embedded, lighter browser on imbatranimOS's pattern to play the music, written
  library-style if code is reused; a libraries repo maybe later. Making it research first, the readings to weigh and the
  "file only if it fits" rule are the controller's calls.
