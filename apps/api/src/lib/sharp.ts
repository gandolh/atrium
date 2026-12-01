import baseSharp from "sharp";

baseSharp.cache(false);
baseSharp.concurrency(1);

export const sharp = baseSharp;
