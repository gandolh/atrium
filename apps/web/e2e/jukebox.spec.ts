import type { Page, Route } from "@playwright/test";
import type { ControlRequest, Player, Track, VoiceChannel } from "@ebook-reader/shared";

import { expect, test } from "./fixtures";

const GUILD = "100000000000000001";
const LOUNGE: VoiceChannel = { id: "200000000000000001", name: "Lounge" };
const READING_ROOM: VoiceChannel = { id: "200000000000000002", name: "Reading room" };
const GARDEN: VoiceChannel = { id: "200000000000000003", name: "Garden" };
const TRACKS: Track[] = ["First song", "Second song", "Third song"].map((title, i) => ({
  id: `stub-track-${i + 1}`,
  title,
  artist: "The Stubs",
  album: "Fixtures",
  trackNumber: i + 1,
  durationSeconds: 180,
}));

// Atrium's half of the Jukebox, played by the test: the page polls the players and sends controls, and this answers
// as atrium would once the bot had acted on them.
function fakeJukebox() {
  let cursor = -1;
  const sent: ControlRequest[] = [];
  const player: Player = {
    guildId: GUILD,
    guildName: "Stub server",
    online: true,
    lastSeenAt: new Date().toISOString(),
    voiceChannel: null,
    voiceChannels: [LOUNGE, READING_ROOM],
    state: "idle",
    playId: 0,
    track: null,
    positionMs: 0,
    positionAt: null,
    shuffle: false,
    repeat: "off",
    queue: [],
    upcoming: TRACKS,
    failure: null,
  };
  const start = (index: number) => {
    cursor = index;
    player.track = TRACKS[index] ?? null;
    player.playId += 1;
    player.state = "playing";
    player.positionMs = 0;
    player.positionAt = new Date().toISOString();
    player.upcoming = TRACKS.slice(index + 1);
  };
  const control = (request: ControlRequest) => {
    sent.push(request);
    if (request.action === "join") {
      player.voiceChannel = player.voiceChannels.find((c) => c.id === request.channelId) ?? null;
    } else if (request.action === "leave") {
      player.voiceChannel = null;
    } else if (request.action === "play") {
      if (player.state === "paused") player.state = "playing";
      else start(Math.max(cursor, 0));
    } else if (request.action === "pause") {
      player.state = "paused";
    } else if (request.action === "next") {
      start(cursor + 1);
    }
  };
  return {
    player,
    sent,
    async install(page: Page): Promise<void> {
      await page.route("**/jukebox/players**", async (route: Route) => {
        const request = route.request();
        player.lastSeenAt = new Date().toISOString();
        if (request.method() === "GET") return route.fulfill({ json: [player] });
        if (request.method() === "POST" && request.url().endsWith(`/jukebox/players/${GUILD}/control`)) {
          control(request.postDataJSON() as ControlRequest);
          return route.fulfill({ json: player });
        }
        return route.fulfill({ status: 404, json: { error: "NOT_STUBBED" } });
      });
    },
  };
}

test("the Jukebox joins a channel, then plays, pauses and skips", async ({ page }) => {
  const jukebox = fakeJukebox();
  await jukebox.install(page);
  await page.goto("jukebox");

  const nowPlaying = page.getByRole("region", { name: "Now playing" });
  const channel = nowPlaying.getByRole("combobox", { name: "Voice channel" });
  await expect(nowPlaying.getByRole("heading", { name: "Nothing playing" })).toBeVisible();
  await expect(nowPlaying.getByRole("button", { name: "Play" })).toBeDisabled();
  await expect(channel).toHaveValue(LOUNGE.id);

  await channel.selectOption(READING_ROOM.id);
  await page.waitForTimeout(3_500);
  await expect(channel, "a poll keeps the channel picked").toHaveValue(READING_ROOM.id);
  await nowPlaying.getByRole("button", { name: "Join" }).click();
  await expect(nowPlaying.getByText("In Reading room")).toBeVisible();
  expect(jukebox.sent.at(-1)).toEqual({ action: "join", channelId: READING_ROOM.id });

  await nowPlaying.getByRole("button", { name: "Play" }).click();
  await expect(nowPlaying.getByText("Playing", { exact: true })).toBeVisible();
  await expect(nowPlaying.getByRole("heading", { name: "First song" })).toBeVisible();

  await nowPlaying.getByRole("button", { name: "Pause" }).click();
  await expect(nowPlaying.getByText("Paused", { exact: true })).toBeVisible();
  await expect(nowPlaying.getByRole("heading", { name: "First song" })).toBeVisible();

  await nowPlaying.getByRole("button", { name: "Play" }).click();
  await expect(nowPlaying.getByText("Playing", { exact: true })).toBeVisible();
  await nowPlaying.getByRole("button", { name: "Next" }).click();
  await expect(nowPlaying.getByRole("heading", { name: "Second song" })).toBeVisible();
  await expect(nowPlaying.getByText("Playing", { exact: true })).toBeVisible();
  expect(jukebox.sent.map((r) => r.action)).toEqual(["join", "play", "pause", "play", "next"]);
});

test("the channel picker follows the channels the bot reports", async ({ page }) => {
  const jukebox = fakeJukebox();
  await jukebox.install(page);
  await page.goto("jukebox");

  const nowPlaying = page.getByRole("region", { name: "Now playing" });
  const channel = nowPlaying.getByRole("combobox", { name: "Voice channel" });
  await channel.selectOption(READING_ROOM.id);
  await nowPlaying.getByRole("button", { name: "Join" }).click();
  await expect(nowPlaying.getByText("In Reading room")).toBeVisible();

  jukebox.player.voiceChannels = [GARDEN, LOUNGE, READING_ROOM];
  await expect(channel.locator("option")).toHaveCount(3);
  await expect(channel, "a new channel keeps the pick").toHaveValue(READING_ROOM.id);

  jukebox.player.voiceChannel = LOUNGE;
  await expect(nowPlaying.getByText("In Lounge")).toBeVisible();
  await expect(channel, "a move made in Discord shows in the picker").toHaveValue(LOUNGE.id);

  await channel.selectOption(GARDEN.id);
  jukebox.player.voiceChannels = [GARDEN, LOUNGE];
  await expect(channel.locator("option")).toHaveCount(2);
  await expect(channel, "a pick still offered stays").toHaveValue(GARDEN.id);

  jukebox.player.voiceChannels = [LOUNGE];
  await expect(channel.locator("option")).toHaveCount(1);
  await expect(channel, "a pick that went falls back to the current channel").toHaveValue(LOUNGE.id);
});
