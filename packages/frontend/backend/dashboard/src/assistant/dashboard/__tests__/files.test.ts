import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { fileKey, readFileKey } from "../fileRef";
import {
  imageSize,
  inspectFile,
  MAX_PDF_PAGES,
  pdfPages,
  sniffMediaType,
} from "../inspectFile";

const bytes = (text: string) => new Uint8Array(Buffer.from(text, "latin1"));

const pdf = (pages: number, extra = "") =>
  bytes(
    `%PDF-1.4\n1 0 obj<</Type/Pages/Count ${pages}>>endobj\n${"2 0 obj<</Type /Page/Parent 1 0 R>>endobj\n".repeat(pages)}${extra}%%EOF`
  );

/** The list of pages packed, as Word and phones write it. */
const packedPdf = (pages: number) => {
  const inner = deflateSync(
    Buffer.from("<</Type/Page/Parent 1 0 R>>".repeat(pages), "latin1")
  );
  return new Uint8Array(
    Buffer.concat([
      Buffer.from(
        "%PDF-1.5\n5 0 obj<</Type/ObjStm/Filter/FlateDecode>>stream\r\n",
        "latin1"
      ),
      inner,
      Buffer.from("\nendstream endobj %%EOF", "latin1"),
    ])
  );
};

function png(width: number, height: number) {
  const file = Buffer.alloc(33);
  file.write("\x89PNG\r\n\x1a\n", 0, "latin1");
  file.write("IHDR", 12, "latin1");
  file.writeUInt32BE(width, 16);
  file.writeUInt32BE(height, 20);
  return new Uint8Array(file);
}

function jpeg(width: number, height: number) {
  const file = Buffer.alloc(40);
  // Start, a block with the camera (10 bytes), then the picture.
  file.set([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x0a], 0);
  file.set([0xff, 0xc0, 0x00, 0x11, 0x08], 14);
  file.writeUInt16BE(height, 19);
  file.writeUInt16BE(width, 21);
  return new Uint8Array(file);
}

describe("a file before Claude gets it", () => {
  it("counts by what it is, not by its name", () => {
    expect(sniffMediaType(png(100, 100))).toBe("image/png");
    expect(sniffMediaType(jpeg(100, 100))).toBe("image/jpeg");
    expect(sniffMediaType(pdf(1))).toBe("application/pdf");
    expect(sniffMediaType(bytes("PK\x03\x04 word"))).toBeNull();
    expect(inspectFile(bytes("<html>"))).toHaveProperty("problem");
  });

  it("has pages that can be counted, also packed ones", () => {
    expect(pdfPages(pdf(3))).toBe(3);
    expect(pdfPages(packedPdf(12))).toBe(12);
    expect(inspectFile(pdf(MAX_PDF_PAGES))).toEqual({
      mediaType: "application/pdf",
    });
    expect(inspectFile(packedPdf(MAX_PDF_PAGES + 1))).toEqual({
      problem: expect.stringContaining(`${MAX_PDF_PAGES + 1} Seiten`),
    });
  });

  it("is refused if it is broken or protected", () => {
    expect(inspectFile(bytes("%PDF-1.4 nothing in it"))).toHaveProperty(
      "problem"
    );
    expect(inspectFile(pdf(1, "trailer<</Encrypt 9 0 R>>"))).toEqual({
      problem: expect.stringContaining("geschützt"),
    });
    const broken = packedPdf(2);
    broken.set([1, 2, 3, 4], 62);
    expect(inspectFile(broken)).toHaveProperty("problem");
  });

  it("has a size the service takes", () => {
    expect(imageSize(png(640, 480), "image/png")).toEqual({
      width: 640,
      height: 480,
    });
    expect(imageSize(jpeg(4032, 3024), "image/jpeg")).toEqual({
      width: 4032,
      height: 3024,
    });
    expect(inspectFile(jpeg(9000, 3000))).toHaveProperty("problem");
    expect(inspectFile(png(1, 1))).toHaveProperty("problem");
    expect(inspectFile(png(2000, 1500))).toEqual({ mediaType: "image/png" });
  });
});

describe("the key of a file", () => {
  const submitId = "a".repeat(24);
  const itemId = "b".repeat(24);

  it("leads back to the file and never shows its path", () => {
    const path = `/user-upload/dashboard/${submitId}/plan.pdf`;
    const key = fileKey({ submitId, kind: "vault", itemId }, path);
    expect(key).not.toContain("plan");
    const read = readFileKey(key);
    expect(read).toMatchObject({ submitId, kind: "vault", itemId });
    expect(read?.isFile(path)).toBe(true);
    expect(read?.isFile(`${path}x`)).toBe(false);
    expect(
      readFileKey(fileKey({ submitId, kind: "answers", itemId: "" }, path))
    ).toMatchObject({ itemId: "" });
  });

  it("is refused if it is made up", () => {
    ["", "x", `${submitId}.secret.-.${"0".repeat(16)}`, "../../etc"].forEach(
      (key) => expect(readFileKey(key)).toBeNull()
    );
  });
});
