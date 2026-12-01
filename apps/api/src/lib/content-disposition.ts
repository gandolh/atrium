const MAX_FALLBACK_CHARS = 80;

const UNSAFE_IN_NAME = /["\\/:*?<>|]/g;

function cleanName(name: string): string {
  return [...name]
    .filter((c) => c.charCodeAt(0) >= 0x20)
    .join("")
    .replace(UNSAFE_IN_NAME, "")
    .replace(/\s+/g, " ")
    .trim();
}

function asciiFallback(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\x20-\x7e]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_FALLBACK_CHARS)
    .trim();
}

/** RFC 8187 percent-encoding: `encodeURIComponent` leaves `'()*` bare, and the grammar does not allow them. */
function encodeExtValue(value: string): string {
  return encodeURIComponent(value).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

export function attachmentDisposition(base: string, extension: string, fallbackBase: string): string {
  const cleaned = cleanName(base);
  const ascii = asciiFallback(cleaned) || fallbackBase;
  const full = `${cleaned || fallbackBase}.${extension}`;
  return `attachment; filename="${ascii}.${extension}"; filename*=UTF-8''${encodeExtValue(full)}`;
}
