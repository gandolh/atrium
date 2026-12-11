import { z } from "zod";
import { isLookupCoverRef, lookupCandidateSchema, type LookupCandidate } from "@ebook-reader/shared";
import { RateGate, fetchJson } from "./lookup-http.js";

const MUSICBRAINZ_SEARCH_URL = "https://musicbrainz.org/ws/2/recording";
const COVER_ART_ARCHIVE_URL = "https://coverartarchive.org";

const SEARCH_LIMIT = 25;

export const musicBrainzGate = new RateGate(1_000);

const releaseSchema = z.object({
  id: z.string(),
  title: z.string(),
  status: z.string().nullish(),
  date: z.string().nullish(),
  "release-group": z
    .object({
      id: z.string(),
      "primary-type": z.string().nullish(),
      "secondary-types": z.array(z.string()).nullish(),
    })
    .nullish(),
  media: z.array(z.object({ track: z.array(z.object({ number: z.string().nullish() })).nullish() })).nullish(),
});
type Release = z.infer<typeof releaseSchema>;

const recordingSchema = z.object({
  id: z.string(),
  title: z.string(),
  score: z.number().nullish(),
  "first-release-date": z.string().nullish(),
  "artist-credit": z.array(z.object({ name: z.string(), joinphrase: z.string().nullish() })).nullish(),
  releases: z.array(releaseSchema).nullish(),
});
type Recording = z.infer<typeof recordingSchema>;

const searchResponseSchema = z.object({ recordings: z.array(recordingSchema).default([]) });

export function searchWords(text: string | undefined | null): string {
  return (text ?? "").replace(/[_\s]+/g, " ").trim();
}

function phrase(text: string): string {
  return `"${text.replace(/[\\"]/g, (c) => `\\${c}`)}"`;
}

export function musicBrainzQuery(title: string, author: string): string {
  const parts: string[] = [];
  if (title) parts.push(`recording:${phrase(title)}`);
  if (author) parts.push(`artist:${phrase(author)}`);
  return parts.join(" AND ");
}

async function searchRecordings(query: string): Promise<Recording[]> {
  const url = new URL(MUSICBRAINZ_SEARCH_URL);
  url.searchParams.set("query", query);
  url.searchParams.set("fmt", "json");
  url.searchParams.set("limit", String(SEARCH_LIMIT));
  await musicBrainzGate.take();
  return searchResponseSchema.parse(await fetchJson(url.toString())).recordings;
}

function recordingRank(recording: Recording): number {
  return (recording.score ?? 0) + 10 * Math.log2(1 + (recording.releases?.length ?? 0));
}

const PRIMARY_TYPE_ORDER: Record<string, number> = { album: 0, single: 1, ep: 1 };

function releaseKey(release: Release): [number, number, number, string] {
  const group = release["release-group"];
  return [
    release.status === "Official" ? 0 : 1,
    PRIMARY_TYPE_ORDER[(group?.["primary-type"] ?? "").toLowerCase()] ?? 2,
    (group?.["secondary-types"]?.length ?? 0) > 0 ? 1 : 0,
    release.date || "9999",
  ];
}

function compareKeys(a: [number, number, number, string], b: [number, number, number, string]): number {
  for (let i = 0; i < 3; i++) {
    const d = (a[i] as number) - (b[i] as number);
    if (d !== 0) return d;
  }
  return a[3] < b[3] ? -1 : a[3] > b[3] ? 1 : 0;
}

function bestRelease(recording: Recording): Release | null {
  const releases = recording.releases ?? [];
  if (releases.length === 0) return null;
  return [...releases].sort((a, b) => compareKeys(releaseKey(a), releaseKey(b)))[0] ?? null;
}

function artistCredit(recording: Recording): string | null {
  const credit = (recording["artist-credit"] ?? [])
    .map((part) => part.name + (part.joinphrase ?? ""))
    .join("")
    .trim();
  return credit || null;
}

function trackNumber(release: Release | null): number | null {
  const number = release?.media?.find((m) => m.track && m.track.length > 0)?.track?.[0]?.number;
  return number && /^\d+$/.test(number) ? Number(number) : null;
}

function yearOf(date: string | null | undefined): number | null {
  const match = /^(\d{4})/.exec(date ?? "");
  return match ? Number(match[1]) : null;
}

const clip = (text: string) => text.trim().slice(0, 500);

function toCandidate(recording: Recording): LookupCandidate | null {
  const release = bestRelease(recording);
  const group = release?.["release-group"]?.id ?? null;
  const parsed = lookupCandidateSchema.safeParse({
    source: "musicbrainz",
    sourceId: recording.id,
    title: clip(recording.title),
    author: artistCredit(recording)?.slice(0, 500) ?? null,
    series: release ? clip(release.title) || null : null,
    seriesIndex: trackNumber(release),
    year: yearOf(release?.date) ?? yearOf(recording["first-release-date"]),
    coverRef: group && isLookupCoverRef("musicbrainz", group) ? group : null,
  });
  return parsed.success ? parsed.data : null;
}

export async function searchMusicBrainz(title: string, author: string, limit: number): Promise<LookupCandidate[]> {
  const query = musicBrainzQuery(title, author);
  let recordings = await searchRecordings(`${query} AND status:official`);
  if (recordings.length === 0) recordings = await searchRecordings(query);

  const ranked = recordings
    .map((recording, order) => ({ recording, rank: recordingRank(recording), order }))
    .sort((a, b) => b.rank - a.rank || a.order - b.order);

  const seen = new Set<string>();
  const candidates: LookupCandidate[] = [];
  for (const { recording } of ranked) {
    const candidate = toCandidate(recording);
    if (!candidate) continue;
    const key = [candidate.title, candidate.author, candidate.series].join("\u0000").toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    candidates.push(candidate);
    if (candidates.length >= limit) break;
  }
  return candidates;
}

export function coverArtArchiveUrl(releaseGroupId: string, size: "thumb" | "full"): string {
  return `${COVER_ART_ARCHIVE_URL}/release-group/${releaseGroupId}/front-${size === "thumb" ? 250 : 500}`;
}
