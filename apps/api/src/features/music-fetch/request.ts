const YOUTUBE_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"]);
const SPOTIFY_HOST = "open.spotify.com";

const LINK = /^[a-z][a-z0-9+.-]*:\/\//i;
const SPOTIFY_URI = /^spotify:\S/i;

export type FetchRequest = { ok: true; url: string } | { ok: false; message: string };

export function readFetchRequest(input: string): FetchRequest {
  const text = input.trim();
  if (text === "") return refused("Give a song's name or a YouTube link");
  if (SPOTIFY_URI.test(text)) return refused("Spotify links wait for spotify-dl");
  return LINK.test(text) ? readLink(text) : { ok: true, url: songSearchUrl(text) };
}

function readLink(text: string): FetchRequest {
  const url = URL.parse(text);
  if (url === null || (url.protocol !== "https:" && url.protocol !== "http:")) {
    return refused(`${text} is not a web link`);
  }
  if (url.host === SPOTIFY_HOST) return refused("Spotify links wait for spotify-dl");
  if (!YOUTUBE_HOSTS.has(url.host)) return refused(`Only YouTube links can be fetched, not ${url.host}`);
  return { ok: true, url: url.href };
}

function songSearchUrl(name: string): string {
  const url = new URL("https://music.youtube.com/search#songs");
  url.searchParams.set("q", name);
  return url.href;
}

function refused(message: string): FetchRequest {
  return { ok: false, message };
}
