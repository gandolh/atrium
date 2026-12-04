export interface LineReading {
  text: string;
  confidence: number;
}

const BLANK = 0;
const COMMA_BELOW: Record<string, string> = { ş: "ș", ţ: "ț", Ş: "Ș", Ţ: "Ț" };

export function decodeCtc(
  probabilities: ArrayLike<number>,
  frames: number,
  classes: number,
  dictionary: readonly string[],
): LineReading {
  let text = "";
  let previous = BLANK;
  let total = 0;
  let counted = 0;
  for (let t = 0; t < frames; t++) {
    let best = 0;
    let top = -Infinity;
    for (let k = 0; k < classes; k++) {
      const p = probabilities[t * classes + k] ?? 0;
      if (p > top) {
        top = p;
        best = k;
      }
    }
    if (best !== BLANK) {
      total += top;
      counted += 1;
      if (best !== previous) text += best <= dictionary.length ? (dictionary[best - 1] ?? "") : " ";
    }
    previous = best;
  }
  return {
    text: text.replace(/[şţŞŢ]/g, (c) => COMMA_BELOW[c] ?? c).trim(),
    confidence: counted ? total / counted : 0,
  };
}
