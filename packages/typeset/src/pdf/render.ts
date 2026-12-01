import { PDFContext, PDFHexString, PDFRawStream, PDFString, decodePDFRawStream } from "pdf-lib";
import type { PDFObject, PDFRef } from "pdf-lib";
import type { Diagnostic } from "@ebook-reader/shared";
import type { FontHandle } from "../font/handle.ts";
import type { DecodedImage, ImageStream } from "../image/index.ts";
import { imageStream } from "../image/index.ts";
import type { Page, PlacedImage } from "../layout/page.ts";
import type { SourceRef } from "../diagnostics.ts";
import { error, hasErrors, internalError, wholeFile } from "../diagnostics.ts";
import { buildPageContent } from "./content.ts";
import type { FontRegistry, ImageRegistry } from "./content.ts";
import { roundToOutput, toGlyphSpace } from "./numbers.ts";
import {
  baseFontName,
  createFontSubset,
  fontBBox,
  fontFlags,
  isCFF,
  serializeSubset,
  subsetFingerprint,
  toUnicodeCMapFor,
  widthsArray,
} from "./subset.ts";
import type { FontSubset } from "./subset.ts";
import { documentId, planSerialization, writeDocument } from "./serialize.ts";

/**
 * PDF emission: positioned pages in, bytes out.
 *
 * This is the bottom of the engine. It does no layout, no measurement and no
 * I/O — it receives `Page`s whose every coordinate is already decided and turns
 * them into a PDF 1.7 file with each face embedded as a subset.
 *
 * **It never throws.** `compile()` has a catch-all above it, but relying on that
 * would report an emission failure as an anonymous engine bug; failures are
 * turned into diagnostics here, where there is enough context to name what went
 * wrong. `pdf` is `null` whenever an error-severity diagnostic was produced.
 *
 * **It is deterministic.** The same `Page[]` produces byte-identical output on
 * every run and every machine. That is a requirement, not a nicety — it is what
 * lets a test assert on bytes at all. Three things had to be pinned for it:
 * no creation date (see `creationDate`), a `/ID` hashed from content rather
 * than from a clock (`serialize.ts`), and subset tags derived from a font's
 * position in the document rather than from pdf-lib's random suffix
 * (`subset.ts`).
 */

export interface RenderPdfOptions {
  /**
   * Project-relative path diagnostics are attributed to — the entrypoint, as
   * far as a reader is concerned. Emission failures have no single source line,
   * so they are reported against the file as a whole.
   */
  file?: string;
  /** Reject rather than allocate above this size. Unset means no cap. */
  maxOutputBytes?: number;
  /** `/Producer`. */
  producer?: string;
  /** `/Title`. Omitted when unset. */
  title?: string;
  /**
   * `/CreationDate`, as a PDF date string (`D:YYYYMMDDHHmmSSZ`). **Omitted by
   * default, and that is deliberate**: a clock read here would make the output
   * unreproducible, so a caller that wants a date must supply one it chose.
   */
  creationDate?: string;
  /**
   * Flate-compress content and CMap streams. On by default; tests turn it off
   * to read the operators back out of the file.
   */
  compressStreams?: boolean;
}

export interface RenderPdfResult {
  /** `null` whenever `diagnostics` contains an error. */
  pdf: Uint8Array | null;
  diagnostics: Diagnostic[];
}

const DEFAULT_PRODUCER = "Atrium typesetting engine";

type PdfValue = PdfDict | PdfList | PDFObject | string | number | boolean | null | undefined;
interface PdfDict {
  [key: string]: PdfValue;
}
type PdfList = PdfValue[];

export function renderPdf(pages: readonly Page[], options: RenderPdfOptions = {}): RenderPdfResult {
  const at = wholeFile(options.file ?? "");
  try {
    return emit(pages, options, at);
  } catch (cause) {
    return { pdf: null, diagnostics: [internalError(at.file, cause)] };
  }
}

function collectFonts(
  pages: readonly Page[],
  at: SourceRef,
): {
  subsets: FontSubset[];
  registry: FontRegistry;
  diagnostics: Diagnostic[];
} {
  const subsets: FontSubset[] = [];
  const diagnostics: Diagnostic[] = [];
  const byId = new Map<string, FontSubset | null>();

  for (const page of pages) {
    for (const item of page.items) {
      if (item.kind !== "glyphrun") continue;
      if (byId.has(item.font.id)) continue;
      try {
        const subset = createFontSubset(item.font, subsets.length);
        subsets.push(subset);
        byId.set(item.font.id, subset);
      } catch (cause) {
        const detail = cause instanceof Error ? cause.message : String(cause);
        diagnostics.push(error("missing-font", at, `cannot embed the face \`${item.font.id}\` — ${detail}`));
        byId.set(item.font.id, null);
      }
    }
  }

  const registry: FontRegistry = {
    use(handle: FontHandle): FontSubset {
      const subset = byId.get(handle.id);
      if (!subset) throw new Error(`font \`${handle.id}\` was not collected before emission`);
      return subset;
    },
  };

  return { subsets, registry, diagnostics };
}

function embedFont(context: PDFContext, font: FontSubset, compress: boolean): PDFRef {
  const upem = font.handle.unitsPerEm;
  const cff = isCFF(font);
  const bytes = serializeSubset(font);
  const name = baseFontName(font);

  const fontFileRef = context.register(
    context.flateStream(bytes, cff ? { Subtype: "CIDFontType0C" } : { Length1: bytes.length }),
  );

  const descriptor: PdfDict = {
    Type: "FontDescriptor",
    FontName: name,
    Flags: fontFlags(font),
    FontBBox: fontBBox(font).map(roundToOutput),
    ItalicAngle: roundToOutput(font.kitFont.italicAngle),
    Ascent: roundToOutput(toGlyphSpace(font.handle.ascent, upem)),
    Descent: roundToOutput(-toGlyphSpace(font.handle.descent, upem)),
    CapHeight: roundToOutput(toGlyphSpace(font.handle.capHeight, upem)),
    XHeight: roundToOutput(toGlyphSpace(font.handle.xHeight, upem)),
    StemV: 0,
  };
  descriptor[cff ? "FontFile3" : "FontFile2"] = fontFileRef;
  const descriptorRef = context.register(context.obj(descriptor));

  const cidFont: PdfDict = {
    Type: "Font",
    Subtype: cff ? "CIDFontType0" : "CIDFontType2",
    BaseFont: name,
    CIDSystemInfo: {
      Registry: PDFString.of("Adobe"),
      Ordering: PDFString.of("Identity"),
      Supplement: 0,
    },
    FontDescriptor: descriptorRef,
    DW: 1000,
    W: widthsArray(font).map((entry) => (Array.isArray(entry) ? entry.map(roundToOutput) : entry)),
  };
  if (!cff) cidFont.CIDToGIDMap = "Identity";
  const cidFontRef = context.register(context.obj(cidFont));

  const cmap = toUnicodeCMapFor(font);
  const toUnicodeRef = context.register(compress ? context.flateStream(cmap) : context.stream(cmap));

  return context.register(
    context.obj({
      Type: "Font",
      Subtype: "Type0",
      BaseFont: name,
      Encoding: "Identity-H",
      DescendantFonts: [cidFontRef],
      ToUnicode: toUnicodeRef,
    }),
  );
}

interface EmbeddedImage {
  /** `/XObject` key on the shared resource dictionary — `Im0`, `Im1`, … */
  resourceName: string;
  /** The file-map key the bytes came from; the identity emission dedupes on. */
  path: string;
  image: DecodedImage;
}

function collectImages(pages: readonly Page[]): { entries: EmbeddedImage[]; registry: ImageRegistry } {
  const entries: EmbeddedImage[] = [];
  const byPath = new Map<string, EmbeddedImage>();
  for (const page of pages) {
    for (const item of page.items) {
      if (item.kind !== "image") continue;
      const placed: PlacedImage = item;
      if (byPath.has(placed.path)) continue;
      const entry: EmbeddedImage = {
        resourceName: `Im${entries.length}`,
        path: placed.path,
        image: placed.image,
      };
      entries.push(entry);
      byPath.set(placed.path, entry);
    }
  }
  return {
    entries,
    registry: {
      use(path: string): string | undefined {
        return byPath.get(path)?.resourceName;
      },
    },
  };
}

function inflate(context: PDFContext, data: Uint8Array): Uint8Array {
  const dict = context.obj({ Filter: "FlateDecode", Length: data.length });
  return decodePDFRawStream(PDFRawStream.of(dict, data)).decode();
}

function colorSpaceValue(stream: ImageStream): PdfValue {
  if (stream.colorSpace.kind === "device") return stream.colorSpace.name;
  return ["Indexed", "DeviceRGB", stream.colorSpace.hival, PDFHexString.of(toHex(stream.colorSpace.lookup))];
}

function toHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) out += (bytes[i] as number).toString(16).padStart(2, "0");
  return out;
}

function embedImageStream(context: PDFContext, stream: ImageStream, compress: boolean): PDFRef {
  const dict: PdfDict = {
    Type: "XObject",
    Subtype: "Image",
    Width: stream.width,
    Height: stream.height,
    BitsPerComponent: stream.bitsPerComponent,
    ColorSpace: colorSpaceValue(stream),
  };
  if (stream.smask !== null) dict.SMask = embedImageStream(context, stream.smask, compress);

  if (stream.filter === null) {
    return context.register(compress ? context.flateStream(stream.data, dict) : context.stream(stream.data, dict));
  }

  dict.Filter = stream.filter;
  if (stream.decodeParms !== null) {
    dict.DecodeParms = {
      Predictor: 15,
      Colors: stream.decodeParms.colors,
      BitsPerComponent: stream.decodeParms.bitsPerComponent,
      Columns: stream.decodeParms.columns,
    };
  }
  return context.register(context.stream(stream.data, dict));
}

function imageFingerprint(entry: EmbeddedImage): string {
  const image = entry.image;
  return `${entry.resourceName}:${entry.path}:${image.format}:${image.pixelWidth}x${image.pixelHeight}:${image.bytes.length}`;
}

function emit(pages: readonly Page[], options: RenderPdfOptions, at: SourceRef): RenderPdfResult {
  const diagnostics: Diagnostic[] = [];

  if (pages.length === 0) {
    diagnostics.push(error("internal", at, "cannot emit a PDF with no pages"));
    return { pdf: null, diagnostics };
  }

  const compress = options.compressStreams ?? true;
  const fonts = collectFonts(pages, at);
  diagnostics.push(...fonts.diagnostics);
  if (hasErrors(diagnostics)) return { pdf: null, diagnostics };

  const images = collectImages(pages);

  const streams: string[] = [];
  for (const page of pages) {
    const content = buildPageContent(page, fonts.registry, images.registry, at);
    diagnostics.push(...content.diagnostics);
    streams.push(content.stream);
  }
  if (hasErrors(diagnostics)) return { pdf: null, diagnostics };

  const context = PDFContext.create();
  const catalogRef = context.nextRef();
  const pagesRef = context.nextRef();

  const contentRefs = streams.map((stream) =>
    context.register(compress ? context.flateStream(stream) : context.stream(stream)),
  );

  const fontEntries: PdfDict = {};
  for (const font of fonts.subsets) {
    fontEntries[font.resourceName] = embedFont(context, font, compress);
  }

  const imageEntries: PdfDict = {};
  for (const entry of images.entries) {
    imageEntries[entry.resourceName] = embedImageStream(
      context,
      imageStream(entry.image, (data) => inflate(context, data)),
      compress,
    );
  }

  const resources: PdfDict = { Font: fontEntries };
  if (images.entries.length > 0) resources.XObject = imageEntries;
  const resourcesRef = context.register(context.obj(resources));

  const pageRefs = pages.map((page, index) =>
    context.register(
      context.obj({
        Type: "Page",
        Parent: pagesRef,
        MediaBox: [0, 0, roundToOutput(page.width), roundToOutput(page.height)],
        Resources: resourcesRef,
        Contents: contentRefs[index],
      }),
    ),
  );

  context.assign(pagesRef, context.obj({ Type: "Pages", Kids: pageRefs, Count: pageRefs.length }));
  context.assign(catalogRef, context.obj({ Type: "Catalog", Pages: pagesRef }));

  const info: PdfDict = {
    Producer: PDFString.of(options.producer ?? DEFAULT_PRODUCER),
  };
  if (options.title !== undefined) info.Title = PDFString.of(options.title);
  if (options.creationDate !== undefined) {
    info.CreationDate = PDFString.of(options.creationDate);
    info.ModDate = PDFString.of(options.creationDate);
  }
  const infoRef = context.register(context.obj(info));

  const id = documentId([
    ...streams,
    ...fonts.subsets.map(subsetFingerprint),
    ...images.entries.map(imageFingerprint),
    ...pages.map((page) => `${page.number}:${page.width}x${page.height}`),
  ]);

  context.trailerInfo.Root = catalogRef;
  context.trailerInfo.Info = infoRef;
  context.trailerInfo.ID = context.obj([PDFHexString.of(id), PDFHexString.of(id)]);

  const plan = planSerialization(context);
  const cap = options.maxOutputBytes;
  if (cap !== undefined && plan.size > cap) {
    diagnostics.push(
      error("limit-exceeded", at, `the PDF would be ${plan.size} bytes, over the ${cap}-byte maxOutputBytes cap`),
    );
    return { pdf: null, diagnostics };
  }

  return { pdf: writeDocument(plan), diagnostics };
}
