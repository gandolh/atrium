/**
 * A `Content-Disposition` value that carries a human name.
 *
 * The plain `filename=` parameter is a latin-1 token, so the name goes out twice: an ASCII fallback there (accents
 * folded, anything else dropped) and the real UTF-8 name in `filename*`, which every current browser prefers. A
 * Romanian title therefore saves as "Încercări.epub" and an old client still gets "Incercari.epub".
 */

/** The longest ASCII fallback, so one header never grows with a long title. */
const MAX_FALLBACK_CHARS = 80;

/** Characters a file name cannot carry on at least one common system. */
const UNSAFE_IN_NAME = /["\\/:*?<>|]/g;

/** The name a person sees: the title with the characters a file system refuses taken out. */
function cleanName(name: string): string {
  return [...name]
    .filter((c) => c.charCodeAt(0) >= 0x20)
    .join("")
    .replace(UNSAFE_IN_NAME, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** `Ș` becomes `S`: decompose, drop the combining marks, then drop whatever is still outside printable ASCII. */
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

/**
 * `attachment; filename="..."; filename*=UTF-8''...` for `<base>.<extension>`. `fallbackBase` stands in when the
 * title is empty or has nothing printable left.
 */
export function attachmentDisposition(base: string, extension: string, fallbackBase: string): string {
  const cleaned = cleanName(base);
  const ascii = asciiFallback(cleaned) || fallbackBase;
  const full = `${cleaned || fallbackBase}.${extension}`;
  return `attachment; filename="${ascii}.${extension}"; filename*=UTF-8''${encodeExtValue(full)}`;
}
