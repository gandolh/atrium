import { basename, posix } from "node:path";
import AdmZip from "adm-zip";
import { sharp } from "../../lib/sharp.js";
import { parseBuffer } from "music-metadata";
import { kindForFormat, type FileType } from "@ebook-reader/shared";

const COVER_WIDTH = 400;
const COVER_HEIGHT = 600;
const AUDIO_COVER_SIZE = 400;
const VIDEO_COVER_BOUND = 640;
const COVER_QUALITY = 78;

const MAX_CONTAINER_BYTES = 1024 * 1024;
const MAX_OPF_BYTES = 8 * 1024 * 1024;
const MAX_COVER_ENTRY_BYTES = 32 * 1024 * 1024;
const MAX_COVER_PIXELS = 40_000_000;

export interface ExtractedMeta {
  title: string;
  author: string | null;
  series: string | null;
  seriesIndex: number | null;
  subjects: string[];
  cover: Buffer | null;
  durationSeconds: number | null;
}

async function toJpegThumbnail(image: Buffer, width: number, height: number): Promise<Buffer | null> {
  try {
    return await sharp(image, { limitInputPixels: MAX_COVER_PIXELS })
      .resize(width, height, { fit: "cover", position: "top" })
      .jpeg({ quality: COVER_QUALITY })
      .toBuffer();
  } catch {
    return null;
  }
}

function toThumbnail(image: Buffer): Promise<Buffer | null> {
  return toJpegThumbnail(image, COVER_WIDTH, COVER_HEIGHT);
}

function toSquareThumbnail(image: Buffer): Promise<Buffer | null> {
  return sharp(image, { limitInputPixels: MAX_COVER_PIXELS })
    .resize(AUDIO_COVER_SIZE, AUDIO_COVER_SIZE, { fit: "cover", position: "centre" })
    .jpeg({ quality: COVER_QUALITY })
    .toBuffer()
    .catch(() => null);
}

export function toVideoThumbnail(image: Buffer): Promise<Buffer | null> {
  return sharp(image, { limitInputPixels: MAX_COVER_PIXELS })
    .resize(VIDEO_COVER_BOUND, VIDEO_COVER_BOUND, { fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: COVER_QUALITY })
    .toBuffer()
    .catch(() => null);
}

function decodeXmlText(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (m, hex: string) => codePointOrRaw(m, Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (m, dec: string) => codePointOrRaw(m, Number.parseInt(dec, 10)))
    .trim();
}

function codePointOrRaw(raw: string, codePoint: number): string {
  try {
    return String.fromCodePoint(codePoint);
  } catch {
    return raw;
  }
}

function tagAttr(tagText: string, attr: string): string | null {
  return new RegExp(`\\b${attr}="([^"]*)"`, "i").exec(tagText)?.[1] ?? null;
}

function findMetaAttr(source: string, matches: (tagText: string) => boolean, readAttr: string): string | null {
  for (const m of source.matchAll(/<meta\b[^>]*>/gi)) {
    if (matches(m[0])) return tagAttr(m[0], readAttr);
  }
  return null;
}

function findMetaText(source: string, matches: (tagText: string) => boolean): string | null {
  for (const m of source.matchAll(/<meta\b[^>]*>/gi)) {
    if (!matches(m[0])) continue;
    if (m[0].trimEnd().endsWith("/>")) return null;
    const rest = source.slice((m.index ?? 0) + m[0].length);
    const close = /^([\s\S]*?)<\/meta>/.exec(rest);
    const body = close?.[1];
    return body === undefined ? null : decodeXmlText(body);
  }
  return null;
}

function firstMatch(source: string, re: RegExp): string | null {
  const m = re.exec(source);
  return m?.[1] ? decodeXmlText(m[1]) : null;
}

function textOrNull(value: string | null): string | null {
  return value?.trim() || null;
}

function allMatches(source: string, re: RegExp): string[] {
  const out: string[] = [];
  for (const m of source.matchAll(re)) {
    const text = m[1] ? decodeXmlText(m[1]) : "";
    if (text) out.push(text);
  }
  return out;
}

function normalizeSubjects(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    const t = v.trim();
    if (t && !seen.has(t)) {
      seen.add(t);
      out.push(t);
    }
  }
  return out;
}

function parseSeriesIndex(raw: string | null): number | null {
  if (raw === null) return null;
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) ? n : null;
}

type ZipEntry = NonNullable<ReturnType<AdmZip["getEntry"]>>;

function readEntry(entry: ZipEntry, limit: number): Buffer {
  const declared = entry.header.size;
  if (declared > limit) {
    console.warn(
      `[extract] refused EPUB entry ${JSON.stringify(entry.entryName)}: declares ${declared} bytes, limit ${limit}`,
    );
    throw new Error(`EPUB entry ${entry.entryName} is over its extraction limit`);
  }
  return entry.getData();
}

function findOpfPath(zip: AdmZip): string | null {
  const container = zip.getEntry("META-INF/container.xml");
  if (!container) return null;
  const xml = readEntry(container, MAX_CONTAINER_BYTES).toString("utf8");
  return firstMatch(xml, /<rootfile[^>]*full-path="([^"]+)"/i);
}

function resolveHref(opfPath: string, href: string): string {
  const dir = posix.dirname(opfPath);
  const joined = dir === "." ? href : posix.join(dir, href);
  return joined.replace(/^\.\//, "");
}

function findCoverHref(opf: string): string | null {
  const epub3 = /<item\b[^>]*\bproperties="[^"]*\bcover-image\b[^"]*"[^>]*>/i.exec(opf);
  if (epub3) {
    const href = /\bhref="([^"]+)"/i.exec(epub3[0]);
    if (href?.[1]) return href[1];
  }
  const coverId = firstMatch(opf, /<meta\b[^>]*\bname="cover"[^>]*\bcontent="([^"]+)"/i);
  if (coverId) {
    const escaped = coverId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const item = new RegExp(`<item\\b[^>]*\\bid="${escaped}"[^>]*>`, "i").exec(opf);
    const href = item ? /\bhref="([^"]+)"/i.exec(item[0]) : null;
    if (href?.[1]) return href[1];
  }
  const anyImage = /<item\b[^>]*\bmedia-type="image\/[^"]+"[^>]*>/i.exec(opf);
  if (anyImage) {
    const href = /\bhref="([^"]+)"/i.exec(anyImage[0]);
    if (href?.[1]) return href[1];
  }
  return null;
}

function findSeries(opf: string): { series: string | null; seriesIndex: number | null } {
  const calibreSeries = textOrNull(findMetaAttr(opf, (tag) => tagAttr(tag, "name") === "calibre:series", "content"));
  if (calibreSeries) {
    const idx = findMetaAttr(opf, (tag) => tagAttr(tag, "name") === "calibre:series_index", "content");
    return { series: calibreSeries, seriesIndex: parseSeriesIndex(idx) };
  }

  for (const m of opf.matchAll(/<meta\b([^>]*)\bproperty="belongs-to-collection"([^>]*)>([\s\S]*?)<\/meta>/gi)) {
    const attrs = `${m[1]} ${m[2]}`;
    const name = textOrNull(decodeXmlText(m[3] ?? ""));
    if (!name) continue;
    const id = tagAttr(attrs, "id");
    if (!id) {
      return { series: name, seriesIndex: null };
    }
    const type = findMetaText(
      opf,
      (tag) => tagAttr(tag, "refines") === `#${id}` && tagAttr(tag, "property") === "collection-type",
    );
    if (type && type.toLowerCase() !== "series") continue;
    const position = findMetaText(
      opf,
      (tag) => tagAttr(tag, "refines") === `#${id}` && tagAttr(tag, "property") === "group-position",
    );
    return { series: name, seriesIndex: parseSeriesIndex(position) };
  }

  return { series: null, seriesIndex: null };
}

async function extractEpub(fileBytes: Buffer, fallbackTitle: string): Promise<ExtractedMeta> {
  let title = fallbackTitle;
  let author: string | null = null;
  let series: string | null = null;
  let seriesIndex: number | null = null;
  let subjects: string[] = [];
  let cover: Buffer | null = null;

  try {
    const zip = new AdmZip(fileBytes);
    const opfPath = findOpfPath(zip);
    if (opfPath) {
      const opfEntry = zip.getEntry(opfPath);
      const opf = opfEntry ? readEntry(opfEntry, MAX_OPF_BYTES).toString("utf8") : "";
      title = textOrNull(firstMatch(opf, /<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i)) ?? fallbackTitle;
      author = textOrNull(firstMatch(opf, /<dc:creator[^>]*>([\s\S]*?)<\/dc:creator>/i));
      subjects = normalizeSubjects(allMatches(opf, /<dc:subject[^>]*>([\s\S]*?)<\/dc:subject>/gi));
      ({ series, seriesIndex } = findSeries(opf));

      const coverHref = findCoverHref(opf);
      if (coverHref) {
        const entry = zip.getEntry(resolveHref(opfPath, decodeURIComponent(coverHref)));
        if (entry) cover = await toThumbnail(readEntry(entry, MAX_COVER_ENTRY_BYTES));
      }
    }
  } catch {
    // fall through with whatever we have
  }

  return { title, author, series, seriesIndex, subjects, cover, durationSeconds: null };
}

async function extractPdf(fileBytes: Buffer, fallbackTitle: string): Promise<ExtractedMeta> {
  let title = fallbackTitle;
  let author: string | null = null;
  let subjects: string[] = [];
  let cover: Buffer | null = null;

  try {
    const { pdf } = await import("pdf-to-img");
    const doc = await pdf(fileBytes, { scale: 1.5 });
    try {
      const info = doc.metadata as Record<string, unknown> | undefined;
      const infoTitle = doc.metadata?.Title;
      if (typeof infoTitle === "string" && infoTitle.trim()) {
        title = infoTitle.trim();
      }
      const infoAuthor = doc.metadata?.Author;
      if (typeof infoAuthor === "string" && infoAuthor.trim()) {
        author = infoAuthor.trim();
      }
      const raw: string[] = [];
      const subject = info?.Subject;
      if (typeof subject === "string") raw.push(subject);
      const keywords = info?.Keywords;
      if (typeof keywords === "string") raw.push(...keywords.split(/[,;]/));
      subjects = normalizeSubjects(raw);

      const page1 = await doc.getPage(1);
      cover = await toThumbnail(page1);
    } finally {
      await doc.destroy();
    }
  } catch {
    // fall through — PDF still stored, no cover
  }

  return { title, author, series: null, seriesIndex: null, subjects, cover, durationSeconds: null };
}

function normalizeDuration(raw: number | undefined): number | null {
  return typeof raw === "number" && Number.isFinite(raw) && raw > 0 ? raw : null;
}

const MEDIA_MIME: Partial<Record<FileType, string>> = {
  mp3: "audio/mpeg",
  mp4: "video/mp4",
  webm: "video/webm",
};

async function extractMedia(fileBytes: Buffer, format: FileType, fallbackTitle: string): Promise<ExtractedMeta> {
  let title = fallbackTitle;
  let author: string | null = null;
  let series: string | null = null;
  let seriesIndex: number | null = null;
  let subjects: string[] = [];
  let cover: Buffer | null = null;
  let durationSeconds: number | null = null;

  try {
    const metadata = await parseBuffer(fileBytes, { mimeType: MEDIA_MIME[format] });
    durationSeconds = normalizeDuration(metadata.format.duration);
    const common = metadata.common;

    if (format === "mp3") {
      const tagTitle = common.title?.trim();
      if (tagTitle) title = tagTitle;
      author = common.artist?.trim() || null;
      series = common.album?.trim() || null;
      seriesIndex = typeof common.track?.no === "number" && Number.isFinite(common.track.no) ? common.track.no : null;
      subjects = normalizeSubjects(common.genre ?? []);
    }

    const picture = common.picture?.[0];
    if (picture) {
      cover =
        format === "mp3"
          ? await toSquareThumbnail(Buffer.from(picture.data))
          : await toVideoThumbnail(Buffer.from(picture.data));
    }
  } catch {
    // Unparseable/corrupt media → keep the filename title, store with no cover.
  }

  return { title, author, series, seriesIndex, subjects, cover, durationSeconds };
}

export async function extractMeta(fileBytes: Buffer, format: FileType, originalName: string): Promise<ExtractedMeta> {
  const fallbackTitle =
    basename(originalName)
      .replace(/\.(epub|pdf|mp3|mp4|webm)$/i, "")
      .trim() || originalName;

  switch (kindForFormat(format)) {
    case "book":
      return format === "epub" ? extractEpub(fileBytes, fallbackTitle) : extractPdf(fileBytes, fallbackTitle);
    case "audio":
    case "video":
      return extractMedia(fileBytes, format, fallbackTitle);
  }
}
