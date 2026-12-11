import { EventEmitter } from "node:events";
import { randomInt } from "node:crypto";
import type { Knex } from "knex";
import {
  comparePlaylistOrder,
  JUKEBOX_FAILURE_BUDGET,
  UPCOMING_LENGTH,
  type BotAdvanceRequest,
  type BotAdvanceResponse,
  type BotCommand,
  type BotCommandsResponse,
  type BotStatusRequest,
  type ControlRequest,
  type Player,
  type QueueAddRequest,
  type SettingsRequest,
  type Track,
} from "@ebook-reader/shared";
import { knex } from "../../db/knex.js";
import { isOnline, storedPicks, storedVoiceChannels, toPlayer, toQueueEntry, toTrack } from "./mapper.js";
import {
  clearQueueRows,
  commandSequence,
  deleteHistoryRow,
  deleteQueueRow,
  getPlayerRow,
  insertCommandRow,
  insertPlayerRow,
  insertQueueRow,
  listCommandRowsAfter,
  listHistoryRows,
  listPlayerRows,
  listQueueRows,
  pushHistoryRow,
  selectTrackRows,
  setQueueSortKey,
  touchAllPlayers,
  updatePlayerRow,
} from "./store.js";
import type { CommandRow, PlayerRow } from "./types.js";
import { present } from "../../lib/present.js";

export class JukeboxError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

const SHUFFLE_LOOKBACK = 50;

export const IDLE_REPORT_GRACE_MS = 5_000;

const commandEvents = new EventEmitter();
commandEvents.setMaxListeners(0);

interface Playlist {
  tracks: Track[];
  byId: Map<string, Track>;
}

async function loadPlaylist(db: Knex): Promise<Playlist> {
  const tracks = (await selectTrackRows(db)).map(toTrack).sort(comparePlaylistOrder);
  return { tracks, byId: new Map(tracks.map((track) => [track.id, track])) };
}

export async function searchTracks(q: string | undefined): Promise<Track[]> {
  const { tracks } = await loadPlaylist(knex);
  const needle = q?.trim().toLowerCase();
  if (!needle) return tracks;
  return tracks.filter((track) =>
    [track.title, track.artist, track.album].some((field) => field?.toLowerCase().includes(needle)),
  );
}

type CommandBody = BotCommand extends infer C ? (C extends BotCommand ? Omit<C, "id" | "guildId"> : never) : never;

type PendingCommand = "join" | "leave" | "play" | "pause" | "resume" | "stop" | "upcoming";

interface Op {
  trx: Knex.Transaction;
  row: PlayerRow;
  playlist: Playlist;
  now: Date;
  commands: PendingCommand[];
  joinChannelId?: string;
}

async function patch(op: Op, changes: Partial<PlayerRow>): Promise<void> {
  const next = { ...changes, updated_at: op.now.toISOString() };
  await updatePlayerRow(op.trx, op.row.guild_id, next);
  op.row = { ...op.row, ...next };
}

function livePosition(row: PlayerRow, now: Date): number {
  if (row.state !== "playing" || row.position_at === null) return row.position_ms;
  return row.position_ms + Math.max(0, now.getTime() - Date.parse(row.position_at));
}

async function ensurePicks(op: Op): Promise<string[]> {
  if (op.row.shuffle !== 1) return [];
  const stored = storedPicks(op.row.shuffle_picks);
  const picks = stored.filter((id) => op.playlist.byId.has(id)).slice(0, UPCOMING_LENGTH);
  const all = op.playlist.tracks.map((track) => track.id);

  if (picks.length < UPCOMING_LENGTH && all.length > 0) {
    const lookback = Math.min(SHUFFLE_LOOKBACK, all.length - 1);
    const recent: string[] = [];
    if (op.row.current_book_id !== null) recent.push(op.row.current_book_id);
    for (const entry of await listHistoryRows(op.trx, op.row.guild_id, SHUFFLE_LOOKBACK)) {
      if (!recent.includes(entry.book_id)) recent.push(entry.book_id);
    }
    const avoid = new Set(recent.slice(0, lookback));
    while (picks.length < UPCOMING_LENGTH) {
      let pool = all.filter((id) => !avoid.has(id) && !picks.includes(id));
      if (pool.length === 0) pool = all.filter((id) => !picks.includes(id));
      if (pool.length === 0) pool = all;
      const pick = pool[randomInt(pool.length)];
      if (pick === undefined) throw new Error("the jukebox has no tracks to pick from");
      picks.push(pick);
    }
  }

  if (JSON.stringify(picks) !== JSON.stringify(stored)) {
    await patch(op, { shuffle_picks: JSON.stringify(picks) });
  }
  return picks;
}

function playlistAfterCursor(op: Op, wrap: boolean): Track | null {
  const { tracks } = op.playlist;
  if (tracks.length === 0) return null;
  const cursor = op.row.playlist_cursor_book_id;
  const index = cursor === null ? -1 : tracks.findIndex((track) => track.id === cursor);
  if (index + 1 < tracks.length) return tracks[index + 1] ?? null;
  return wrap ? (tracks[0] ?? null) : null;
}

async function computeUpcoming(op: Op, count = UPCOMING_LENGTH): Promise<Track[]> {
  const upcoming: Track[] = [];
  for (const entry of await listQueueRows(op.trx, op.row.guild_id)) {
    if (upcoming.length === count) return upcoming;
    const track = op.playlist.byId.get(entry.book_id);
    if (track) upcoming.push(track);
  }
  if (op.row.shuffle === 1) {
    for (const id of await ensurePicks(op)) {
      if (upcoming.length === count) break;
      const track = op.playlist.byId.get(id);
      if (track) upcoming.push(track);
    }
    return upcoming;
  }
  const { tracks } = op.playlist;
  let index = tracks.findIndex((track) => track.id === op.row.playlist_cursor_book_id);
  while (upcoming.length < count && tracks.length > 0) {
    index += 1;
    if (index >= tracks.length) {
      if (op.row.repeat !== "all") break;
      index = 0;
    }
    const track = tracks[index];
    if (track === undefined) break;
    upcoming.push(track);
  }
  return upcoming;
}

interface NextPick {
  track: Track;
  fromPlaylist: boolean;
}

async function takeNext(op: Op, wrapAnyway = false): Promise<NextPick | null> {
  for (const entry of await listQueueRows(op.trx, op.row.guild_id)) {
    await deleteQueueRow(op.trx, op.row.guild_id, entry.id);
    const track = op.playlist.byId.get(entry.book_id);
    if (track) return { track, fromPlaylist: false };
  }
  if (op.row.shuffle === 1) {
    const [first, ...rest] = await ensurePicks(op);
    if (first === undefined) return null;
    await patch(op, { shuffle_picks: JSON.stringify(rest) });
    return { track: present(op.playlist.byId.get(first), "a picked Track"), fromPlaylist: true };
  }
  const track = playlistAfterCursor(op, wrapAnyway || op.row.repeat === "all");
  return track ? { track, fromPlaylist: true } : null;
}

async function retireCurrent(op: Op): Promise<void> {
  if (op.row.current_book_id === null) return;
  await pushHistoryRow(op.trx, {
    guild_id: op.row.guild_id,
    book_id: op.row.current_book_id,
    from_playlist: op.row.current_from_playlist,
    played_at: op.now.toISOString(),
  });
}

async function startTrack(op: Op, pick: NextPick, options: { retire: boolean; moveCursor?: boolean }): Promise<void> {
  if (options.retire) await retireCurrent(op);
  const moveCursor = options.moveCursor ?? pick.fromPlaylist;
  await patch(op, {
    state: "playing",
    play_id: op.row.play_id + 1,
    current_book_id: pick.track.id,
    current_from_playlist: pick.fromPlaylist ? 1 : 0,
    position_ms: 0,
    position_at: op.now.toISOString(),
    idle_reported_at: null,
    failure: null,
    ...(moveCursor ? { playlist_cursor_book_id: pick.track.id } : {}),
  });
  await ensurePicks(op);
}

async function goIdle(op: Op, extra: Partial<PlayerRow> = {}): Promise<void> {
  await retireCurrent(op);
  await patch(op, {
    state: "idle",
    current_book_id: null,
    position_ms: 0,
    position_at: null,
    idle_reported_at: null,
    failed_advances: 0,
    ...extra,
  });
}

async function expireIdleReport(op: Op): Promise<void> {
  if (op.row.idle_reported_at === null || op.row.state === "idle") return;
  if (op.now.getTime() - Date.parse(op.row.idle_reported_at) < IDLE_REPORT_GRACE_MS) return;
  await goIdle(op);
}

async function next(op: Op): Promise<void> {
  const pick = await takeNext(op);
  if (pick) {
    await startTrack(op, pick, { retire: true });
    op.commands.push("play");
  } else {
    await goIdle(op);
    op.commands.push("stop");
  }
}

async function replayCurrent(op: Op): Promise<boolean> {
  const track = op.row.current_book_id === null ? undefined : op.playlist.byId.get(op.row.current_book_id);
  if (!track) return false;
  await startTrack(
    op,
    { track, fromPlaylist: op.row.current_from_playlist === 1 },
    { retire: false, moveCursor: false },
  );
  return true;
}

async function previous(op: Op): Promise<void> {
  for (const entry of await listHistoryRows(op.trx, op.row.guild_id, 1)) {
    await deleteHistoryRow(op.trx, entry.id);
    const track = op.playlist.byId.get(entry.book_id);
    if (!track) continue;
    const fromPlaylist = entry.from_playlist === 1;
    await startTrack(op, { track, fromPlaylist }, { retire: false, moveCursor: fromPlaylist && op.row.shuffle !== 1 });
    op.commands.push("play");
    return;
  }
  if (await replayCurrent(op)) op.commands.push("play");
}

async function applyControl(op: Op, request: ControlRequest): Promise<void> {
  switch (request.action) {
    case "play": {
      if (op.row.state === "paused") {
        await patch(op, { state: "playing", position_at: op.now.toISOString() });
        op.commands.push("resume");
      } else if (op.row.state === "idle") {
        const pick = await takeNext(op, true);
        if (pick) {
          await startTrack(op, pick, { retire: true });
          op.commands.push("play");
        }
      }
      return;
    }
    case "pause":
      if (op.row.state === "playing") {
        await patch(op, {
          state: "paused",
          position_ms: livePosition(op.row, op.now),
          position_at: op.now.toISOString(),
        });
        op.commands.push("pause");
      }
      return;
    case "resume":
      if (op.row.state === "paused") {
        await patch(op, { state: "playing", position_at: op.now.toISOString() });
        op.commands.push("resume");
      }
      return;
    case "next":
      return next(op);
    case "previous":
      return previous(op);
    case "stop":
      await goIdle(op);
      op.commands.push("stop");
      return;
    case "leave":
      await goIdle(op, { voice_channel_id: null, voice_channel_name: null });
      op.commands.push("leave");
      return;
    case "join": {
      const known = storedVoiceChannels(op.row.voice_channels).find((channel) => channel.id === request.channelId);
      await patch(op, { voice_channel_id: request.channelId, voice_channel_name: known?.name ?? null });
      op.joinChannelId = request.channelId;
      op.commands.push("join");
      return;
    }
    case "playTrack": {
      const track = op.playlist.byId.get(request.bookId);
      if (!track) throw new JukeboxError(400, "NOT_A_TRACK");
      await startTrack(op, { track, fromPlaylist: true }, { retire: true });
      op.commands.push("play");
      return;
    }
  }
}

async function writeCommands(op: Op): Promise<boolean> {
  if (op.commands.length === 0) return false;
  const upcoming = await computeUpcoming(op);
  for (const kind of op.commands) {
    let body: CommandBody;
    switch (kind) {
      case "play": {
        const track = op.row.current_book_id === null ? undefined : op.playlist.byId.get(op.row.current_book_id);
        if (!track) continue;
        body = { kind, playId: op.row.play_id, track, upcoming };
        break;
      }
      case "upcoming":
        body = { kind, upcoming };
        break;
      case "join":
        body = { kind, channelId: present(op.joinChannelId, "the channel to join") };
        break;
      default:
        body = { kind };
    }
    await insertCommandRow(op.trx, op.row.guild_id, JSON.stringify(body), op.now);
  }
  return true;
}

async function buildPlayer(op: Op): Promise<Player> {
  const queueRows = await listQueueRows(op.trx, op.row.guild_id);
  const queue = queueRows.flatMap((entry) => {
    const track = op.playlist.byId.get(entry.book_id);
    return track ? [toQueueEntry(entry, track)] : [];
  });
  const upcoming = await computeUpcoming(op);
  const track = op.row.current_book_id === null ? null : (op.playlist.byId.get(op.row.current_book_id) ?? null);
  return toPlayer(op.row, { track, queue, upcoming, now: op.now });
}

async function withPlayer<T>(
  guildId: string,
  fn: (op: Op) => Promise<T>,
  options: { create?: (trx: Knex.Transaction, now: Date) => Promise<void> } = {},
): Promise<T> {
  const now = new Date();
  let wrote = false;
  const result = await knex.transaction(async (trx) => {
    let row = await getPlayerRow(trx, guildId);
    if (!row && options.create) {
      await options.create(trx, now);
      row = await getPlayerRow(trx, guildId);
    }
    if (!row) throw new JukeboxError(404, "PLAYER_NOT_FOUND");
    const op: Op = { trx, row, playlist: await loadPlaylist(trx), now, commands: [] };
    await expireIdleReport(op);
    const value = await fn(op);
    wrote = await writeCommands(op);
    return value;
  });
  if (wrote) commandEvents.emit("command");
  return result;
}

export async function listPlayers(): Promise<Player[]> {
  const now = new Date();
  return knex.transaction(async (trx) => {
    const playlist = await loadPlaylist(trx);
    const players: Player[] = [];
    for (const row of await listPlayerRows(trx)) {
      const op: Op = { trx, row, playlist, now, commands: [] };
      await expireIdleReport(op);
      players.push(await buildPlayer(op));
    }
    return players;
  });
}

export async function readPlayer(guildId: string): Promise<Player> {
  return withPlayer(guildId, buildPlayer);
}

const NEEDS_VOICE = new Set<ControlRequest["action"]>(["play", "resume", "next", "previous", "playTrack"]);

export async function control(guildId: string, request: ControlRequest): Promise<Player> {
  return withPlayer(guildId, async (op) => {
    if (!isOnline(op.row, op.now)) throw new JukeboxError(409, "PLAYER_OFFLINE");
    if (NEEDS_VOICE.has(request.action) && op.row.voice_channel_id === null) {
      throw new JukeboxError(409, "NOT_IN_VOICE");
    }
    await applyControl(op, request);
    return buildPlayer(op);
  });
}

export async function changeSettings(guildId: string, request: SettingsRequest): Promise<Player> {
  return withPlayer(guildId, async (op) => {
    const changes: Partial<PlayerRow> = {};
    if (request.repeat !== undefined) changes.repeat = request.repeat;
    if (request.shuffle !== undefined && (request.shuffle ? 1 : 0) !== op.row.shuffle) {
      changes.shuffle = request.shuffle ? 1 : 0;
      changes.shuffle_picks = "[]";
    }
    await patch(op, changes);
    op.commands.push("upcoming");
    return buildPlayer(op);
  });
}

export type QueueAdder = { kind: "profile"; name: string } | { kind: "discord"; name: string };

export async function addToQueue(guildId: string, request: QueueAddRequest, adder: QueueAdder): Promise<Player> {
  return withPlayer(guildId, async (op) => {
    if (!op.playlist.byId.has(request.bookId)) throw new JukeboxError(400, "NOT_A_TRACK");
    const entries = await listQueueRows(op.trx, op.row.guild_id);
    const firstEntry = entries[0];
    const lastEntry = entries.at(-1);
    const sortKey =
      firstEntry === undefined || lastEntry === undefined
        ? 0
        : request.at === "next"
          ? firstEntry.sort_key - 1
          : lastEntry.sort_key + 1;
    await insertQueueRow(op.trx, {
      guild_id: op.row.guild_id,
      book_id: request.bookId,
      sort_key: sortKey,
      added_by_kind: adder.kind,
      added_by_name: adder.name,
      added_at: op.now.toISOString(),
    });
    op.commands.push("upcoming");
    return buildPlayer(op);
  });
}

export async function removeFromQueue(guildId: string, entryId: number): Promise<Player> {
  return withPlayer(guildId, async (op) => {
    if ((await deleteQueueRow(op.trx, op.row.guild_id, entryId)) === 0) {
      throw new JukeboxError(404, "ENTRY_NOT_FOUND");
    }
    op.commands.push("upcoming");
    return buildPlayer(op);
  });
}

export async function moveInQueue(guildId: string, entryId: number, toIndex: number): Promise<Player> {
  return withPlayer(guildId, async (op) => {
    const entries = await listQueueRows(op.trx, op.row.guild_id);
    const from = entries.findIndex((entry) => entry.id === entryId);
    if (from === -1) throw new JukeboxError(404, "ENTRY_NOT_FOUND");
    const [moved] = entries.splice(from, 1);
    if (moved === undefined) throw new JukeboxError(404, "ENTRY_NOT_FOUND");
    entries.splice(Math.min(toIndex, entries.length), 0, moved);
    for (const [index, entry] of entries.entries()) {
      if (entry.sort_key !== index) await setQueueSortKey(op.trx, entry.id, index);
    }
    op.commands.push("upcoming");
    return buildPlayer(op);
  });
}

export async function clearQueue(guildId: string): Promise<Player> {
  return withPlayer(guildId, async (op) => {
    await clearQueueRows(op.trx, op.row.guild_id);
    op.commands.push("upcoming");
    return buildPlayer(op);
  });
}

export async function deleteTrack(bookId: string, deleteRow: (trx: Knex.Transaction) => Promise<void>): Promise<void> {
  const now = new Date();
  let wrote = false;
  await knex.transaction(async (trx) => {
    const rows = (await listPlayerRows(trx)).filter(
      (row) => row.playlist_cursor_book_id === bookId || row.current_book_id === bookId,
    );
    if (rows.length > 0) {
      const full = await loadPlaylist(trx);
      const index = full.tracks.findIndex((track) => track.id === bookId);
      const before = index > 0 ? (full.tracks[index - 1]?.id ?? null) : null;
      const tracks = full.tracks.filter((track) => track.id !== bookId);
      const playlist: Playlist = { tracks, byId: new Map(tracks.map((track) => [track.id, track])) };

      for (const row of rows) {
        const op: Op = { trx, row, playlist, now, commands: [] };
        if (row.playlist_cursor_book_id === bookId) await patch(op, { playlist_cursor_book_id: before });
        if (row.current_book_id === bookId) {
          const pick = row.state === "playing" ? await takeNext(op) : null;
          if (pick) {
            await startTrack(op, pick, { retire: false });
            op.commands.push("play");
          } else {
            await patch(op, {
              state: "idle",
              current_book_id: null,
              position_ms: 0,
              position_at: null,
              idle_reported_at: null,
              failed_advances: 0,
            });
            op.commands.push("stop");
          }
        } else {
          op.commands.push("upcoming");
        }
        if (await writeCommands(op)) wrote = true;
      }
    }
    await deleteRow(trx);
  });
  if (wrote) commandEvents.emit("command");
}

export async function reportStatus(request: BotStatusRequest): Promise<{ upcoming: Track[] }> {
  return withPlayer(
    request.guildId,
    async (op) => {
      const changes: Partial<PlayerRow> = {
        guild_name: request.guildName,
        voice_channel_id: request.voiceChannel?.id ?? null,
        voice_channel_name: request.voiceChannel?.name ?? null,
        voice_channels: JSON.stringify(request.voiceChannels),
        last_seen_at: op.now.toISOString(),
      };
      const believed = op.row.state;
      const aboutCurrentPlay = request.playId === op.row.play_id && believed !== "idle";
      const voiceAlreadyMissing = op.row.voice_channel_id === null;
      if (aboutCurrentPlay && request.state === "idle") {
        changes.idle_reported_at = op.row.idle_reported_at ?? op.now.toISOString();
      } else if (aboutCurrentPlay) {
        changes.state = request.state;
        changes.position_ms = request.positionMs;
        changes.position_at = op.now.toISOString();
        changes.idle_reported_at = null;
      }
      await patch(op, changes);
      const lostVoice = aboutCurrentPlay && request.voiceChannel === null && voiceAlreadyMissing;
      if (lostVoice || (op.row.state === "idle" && op.row.current_book_id !== null)) await goIdle(op);
      return { upcoming: await computeUpcoming(op) };
    },
    {
      create: (trx, now) =>
        insertPlayerRow(trx, {
          guild_id: request.guildId,
          guild_name: request.guildName,
          updated_at: now.toISOString(),
        }),
    },
  );
}

export async function advance(guildId: string, request: BotAdvanceRequest): Promise<BotAdvanceResponse> {
  return withPlayer(guildId, async (op) => {
    if (request.playId !== op.row.play_id) return { play: null, stale: true };
    await patch(op, { last_seen_at: op.now.toISOString() });
    if (op.row.state === "idle") return { play: null };
    if (request.reason === "error") {
      const failures = op.row.failed_advances + 1;
      if (failures >= JUKEBOX_FAILURE_BUDGET) {
        const title = op.row.current_book_id === null ? undefined : op.playlist.byId.get(op.row.current_book_id)?.title;
        await goIdle(op, {
          failure: `${failures} songs in a row would not play${title ? `, the last “${title}”` : ""}.`,
        });
        return { play: null };
      }
      await patch(op, { failed_advances: failures });
    } else if (op.row.failed_advances !== 0) {
      await patch(op, { failed_advances: 0 });
    }
    const replayed = request.reason === "ended" && op.row.repeat === "one" && (await replayCurrent(op));
    if (!replayed) {
      const pick = await takeNext(op);
      if (!pick) {
        await goIdle(op);
        return { play: null };
      }
      await startTrack(op, pick, { retire: true });
    }
    const track = present(
      op.playlist.byId.get(present(op.row.current_book_id, "the current book")),
      "the current Track",
    );
    return { play: { playId: op.row.play_id, track, upcoming: await computeUpcoming(op) } };
  });
}

function toCommand(row: CommandRow): BotCommand {
  return { ...(JSON.parse(row.body) as object), id: row.id, guildId: row.guild_id } as BotCommand;
}

async function idleAfterRestart(): Promise<void> {
  const now = new Date();
  await knex.transaction(async (trx) => {
    const rows = (await listPlayerRows(trx)).filter((row) => row.state !== "idle" || row.current_book_id !== null);
    if (rows.length === 0) return;
    const playlist = await loadPlaylist(trx);
    for (const row of rows) {
      await goIdle({ trx, row, playlist, now, commands: [] }, { voice_channel_id: null, voice_channel_name: null });
    }
  });
}

export function releaseLongPolls(): void {
  commandEvents.emit("release");
}

export async function pollCommands(
  after: number | undefined,
  waitSeconds: number,
  onClose: (listener: () => void) => void,
): Promise<BotCommandsResponse> {
  await touchAllPlayers(knex, new Date().toISOString());
  const sequence = await commandSequence(knex);
  if (after === undefined) {
    await idleAfterRestart();
    return { cursor: sequence, commands: [] };
  }
  if (after > sequence) return { cursor: sequence, commands: [] };

  let rows = await listCommandRowsAfter(knex, after);
  if (rows.length === 0 && waitSeconds > 0) {
    let gone = false;
    await new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        commandEvents.off("command", done);
        commandEvents.off("release", hangUp);
        resolve();
      };
      const hangUp = () => {
        gone = true;
        done();
      };
      const timer = setTimeout(done, waitSeconds * 1000);
      commandEvents.on("command", done);
      commandEvents.on("release", hangUp);
      onClose(hangUp);
    });
    if (gone) return { cursor: after, commands: [] };
    rows = await listCommandRowsAfter(knex, after);
  }
  await touchAllPlayers(knex, new Date().toISOString());
  return {
    cursor: rows.at(-1)?.id ?? after,
    commands: rows.map(toCommand),
  };
}
