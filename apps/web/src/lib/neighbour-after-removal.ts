/** Where the focus goes once `removed` leaves a list: the item after it, else the one before it. */
export function neighbourAfterRemoval<T>(items: readonly T[], removed: T): T | null {
  const at = items.indexOf(removed);
  if (at === -1) return null;
  return items[at + 1] ?? items[at - 1] ?? null;
}

export function elementsMarked(attribute: string): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(`[${attribute}]`)];
}
