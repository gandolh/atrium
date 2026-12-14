/** The formats the figures, tables and bibliography work implements. Anything else is a diagnostic naming it. */
export type ImageFormat = "png" | "jpeg";

/**
 * An image's own size, as its bytes declare it — before any sizing key is
 * applied. `width`/`height` are in PDF points: a raster image has pixels and a
 * resolution, and turning that into points is decode's job so nothing
 * downstream has to think about DPI.
 */
export interface DecodedImage {
  format: ImageFormat;
  /** Intrinsic width in points. */
  width: number;
  /** Intrinsic height in points. */
  height: number;
  pixelWidth: number;
  pixelHeight: number;
  /** The bytes, unchanged, ready for `pdf/render.ts` to embed as an `XObject`. */
  bytes: Uint8Array;
}
