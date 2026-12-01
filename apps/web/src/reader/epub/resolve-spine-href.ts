import type { Book } from "epubjs";

export function resolveSpineHref(book: Book, href: string): string | null {
  const [file, anchor] = href.split("#");

  const spine = book.spine as unknown as {
    get(target: string): unknown;
    spineItems?: Array<{ href?: string }>;
  };

  try {
    if (file && spine.get(file)) return href;
  } catch {
    /* fall through to suffix matching */
  }

  const items = spine.spineItems ?? [];
  const match = items.find((item) => item.href === file || (item.href?.endsWith(`/${file}`) ?? false));
  if (match?.href) return anchor ? `${match.href}#${anchor}` : match.href;

  return null;
}
