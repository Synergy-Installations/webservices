/**
 * Looks into a file before Claude gets it — pure, server only. The API refuses
 * the whole request because of one file it cannot read, and the file stays in
 * the conversation: a broken one would end it for good.
 */
import { inflateSync } from "node:zlib";

/** Every page costs like a picture and a page of text together. */
export const MAX_PDF_PAGES = 40;
/** The API refuses larger pictures. */
const MAX_IMAGE_SIDE = 8_000;
const MIN_IMAGE_SIDE = 8;

const latin1 = (bytes: Uint8Array): string =>
  Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString(
    "latin1"
  );

/** What it really is, whatever its name says; null if Claude cannot read it. */
export function sniffMediaType(bytes: Uint8Array): string | null {
  const head = latin1(bytes.subarray(0, 1024));
  if (head.startsWith("\xff\xd8\xff")) return "image/jpeg";
  if (head.startsWith("\x89PNG\r\n\x1a\n")) return "image/png";
  if (/^GIF8[79]a/.test(head)) return "image/gif";
  if (/^RIFF[\s\S]{4}WEBP/.test(head)) return "image/webp";
  // A few bytes in front are allowed and do occur.
  return head.includes("%PDF-") ? "application/pdf" : null;
}

type Size = { width: number; height: number };

function jpegSize(view: DataView): Size | null {
  let at = 2;
  while (at + 9 < view.byteLength) {
    if (view.getUint8(at) !== 0xff) return null;
    const marker = view.getUint8(at + 1);
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    const isFrame =
      marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrame) {
      return { height: view.getUint16(at + 5), width: view.getUint16(at + 7) };
    }
    at += 2 + view.getUint16(at + 2);
  }
  return null;
}

function webpSize(view: DataView): Size | null {
  const kind = view.getUint8(15);
  // "VP8X", "VP8L" and "VP8 "
  if (kind === 0x58) {
    const at = (offset: number) => view.getUint32(offset, true) & 0xffffff;
    return { width: at(24) + 1, height: at(27) + 1 };
  }
  if (kind === 0x4c) {
    const bits = view.getUint32(21, true);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  return {
    width: view.getUint16(26, true) & 0x3fff,
    height: view.getUint16(28, true) & 0x3fff,
  };
}

/** Width and height as the file states them; null if it does not. */
export function imageSize(bytes: Uint8Array, mediaType: string): Size | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    switch (mediaType) {
      case "image/png":
        return { width: view.getUint32(16), height: view.getUint32(20) };
      case "image/gif":
        return {
          width: view.getUint16(6, true),
          height: view.getUint16(8, true),
        };
      case "image/jpeg":
        return jpegSize(view);
      case "image/webp":
        return webpSize(view);
      default:
        return null;
    }
  } catch {
    return null;
  }
}

const pagesIn = (text: string): number =>
  text.match(/\/Type\s*\/Page(?![A-Za-z])/g)?.length ?? 0;

/** Unpacked parts together: a small file may not blow up the server. */
const MAX_UNPACKED = 60 * 1024 * 1024;

/**
 * How many pages a PDF has, null if that cannot be said. Newer files keep
 * their list of pages packed („object streams“), so those are unpacked.
 */
export function pdfPages(bytes: Uint8Array): number | null {
  const text = latin1(bytes);
  let pages = pagesIn(text);
  let left = MAX_UNPACKED;
  const streams = /\/Type\s*\/ObjStm\b/g;
  for (let match = streams.exec(text); match; match = streams.exec(text)) {
    const start = /stream\r?\n/g;
    start.lastIndex = match.index;
    const opening = start.exec(text);
    if (!opening) break;
    const from = opening.index + opening[0].length;
    const to = text.indexOf("endstream", from);
    if (to < 0) break;
    try {
      const unpacked = inflateSync(bytes.subarray(from, to), {
        maxOutputLength: left,
      });
      left -= unpacked.byteLength;
      pages += pagesIn(latin1(unpacked));
    } catch {
      return null;
    }
    if (left <= 0) return null;
  }
  return pages || null;
}

/** Protected with a password, or against copying: the API cannot open it. */
const isEncrypted = (bytes: Uint8Array): boolean =>
  /\/Encrypt\s+(\d+\s+\d+\s+R|<<)/.test(latin1(bytes));

/** Its real type, or a sentence why Claude does not get it. */
export function inspectFile(
  bytes: Uint8Array
): { mediaType: string } | { problem: string } {
  const mediaType = sniffMediaType(bytes);
  if (!mediaType) {
    return {
      problem: "Lesbar sind nur PDF und Bilder (JPG, PNG, GIF, WebP).",
    };
  }
  if (mediaType !== "application/pdf") {
    const size = imageSize(bytes, mediaType);
    const sides = size ? [size.width, size.height] : [];
    if (!size || sides.some((side) => side < MIN_IMAGE_SIDE)) {
      return { problem: "Das Bild lässt sich nicht öffnen." };
    }
    return sides.some((side) => side > MAX_IMAGE_SIDE)
      ? { problem: "Das Bild ist zu groß zum Lesen." }
      : { mediaType };
  }
  if (isEncrypted(bytes)) {
    return { problem: "Das PDF ist geschützt und lässt sich nicht lesen." };
  }
  const pages = pdfPages(bytes);
  if (pages === null) return { problem: "Das PDF lässt sich nicht lesen." };
  return pages > MAX_PDF_PAGES
    ? {
        problem: `Das PDF hat ${pages} Seiten. Lesbar sind höchstens ${MAX_PDF_PAGES}.`,
      }
    : { mediaType };
}
