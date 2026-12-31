import { AsyncLocalStorage } from "node:async_hooks";
import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it, vi } from "vitest";
import { zipNames, type ZipEntry, zipStream } from "../zip";

const bytes = (text: string) => new TextEncoder().encode(text);
const inParts = (...parts: string[]) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      parts.forEach((part) => controller.enqueue(bytes(part)));
      controller.close();
    },
  });
const unpack = async (entries: ZipEntry[]) => {
  const packed = new Uint8Array(
    await new Response(
      zipStream(entries, (names) => ({
        name: "Es fehlt etwas.txt",
        text: names.join("\n"),
      }))
    ).arrayBuffer()
  );
  return Object.fromEntries(
    Object.entries(unzipSync(packed)).map(([name, content]) => [
      name,
      strFromU8(content),
    ])
  );
};

describe("zipNames", () => {
  it("keeps names apart and inside their folder", () => {
    expect(
      zipNames([
        { folder: "Pläne", name: "Plan.pdf" },
        { folder: "Pläne", name: "plan.pdf" },
        { folder: "Fotos", name: "Plan.pdf" },
        { folder: "Fotos", name: "../../etc/passwd" },
        { folder: "Fotos", name: "Dach: Süd?.jpg" },
        { folder: "Fotos", name: "" },
      ])
    ).toEqual([
      "Pläne/Plan.pdf",
      "Pläne/plan (2).pdf",
      "Fotos/Plan.pdf",
      "Fotos/-..-etc-passwd",
      "Fotos/Dach- Süd-.jpg",
      "Fotos/Datei",
    ]);
  });
});

describe("zipStream", () => {
  it("has every file whole, also big ones that come in parts", async () => {
    const big = "x".repeat(300_000);
    expect(
      await unpack([
        { name: "Inhalt.pdf", open: async () => bytes("Deckblatt") },
        { name: "Pläne/Süd.pdf", open: async () => inParts("a", big, "b") },
        { name: "leer.txt", open: async () => inParts() },
      ])
    ).toEqual({
      "Inhalt.pdf": "Deckblatt",
      "Pläne/Süd.pdf": `a${big}b`,
      "leer.txt": "",
    });
  });

  it("says which file is missing", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(
      await unpack([
        { name: "a.pdf", open: () => Promise.reject(new Error("gone")) },
        { name: "b.pdf", open: async () => bytes("b") },
      ])
    ).toEqual({ "b.pdf": "b", "Es fehlt etwas.txt": "a.pdf" });
    error.mockRestore();
  });

  it("fails if a file breaks off in the middle", async () => {
    const broken = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(new Error("connection lost"));
      },
    });
    await expect(
      unpack([{ name: "a.pdf", open: async () => broken }])
    ).rejects.toThrow();
  });

  it("opens files in the frame it was made in", async () => {
    const frame = new AsyncLocalStorage<string>();
    const seen: unknown[] = [];
    const stream = frame.run("holz", () =>
      zipStream(
        ["a", "b"].map((name) => ({
          name,
          open: async () => {
            seen.push(frame.getStore());
            return inParts(name);
          },
        })),
        () => ({ name: "", text: "" })
      )
    );
    await new Response(stream).arrayBuffer();
    expect(seen).toEqual(["holz", "holz"]);
  });
});
