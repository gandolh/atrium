import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      font: ["display", "reading", "ui", "code"],
      radius: ["card", "cover", "tile", "chip"],
      shadow: ["l1", "lift", "float", "bar"],
      text: ["display", "display-phone", "wordmark", "title", "body", "ui", "micro", "input-phone"],
      ease: ["paper"],
    },
    classGroups: {
      z: [{ z: ["raised", "sticky", "chrome", "overlay", "dock", "popup", "toast"] }],
    },
  },
  override: {
    conflictingClassGroups: { "font-size": [] },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
