import { expect, it } from "vitest";
import { fileChanges, storedFileOf, type UploadFile } from "../uploads";

const file = (name: string, status = "uploaded"): UploadFile => ({
  name,
  size: 1,
  type: "image/jpeg",
  filePath: `/${name}`,
  status,
  createdAt: new Date(0),
  previewUrl: "blob:x",
});
const [a, b, c] = ["a", "b", "c"].map((name) => file(name));

it("sends only what was added and taken out", () => {
  expect(fileChanges([a, b], [b, c])).toEqual({
    addAssets: [storedFileOf(c)],
    removeAssets: ["/a"],
  });
  expect(fileChanges([a, b], [a, b])).toEqual({
    addAssets: [],
    removeAssets: [],
  });
});

it("leaves out what did not arrive", () => {
  expect(
    fileChanges(
      [file("old", "error")],
      [file("old", "error"), file("x", "error")]
    )
  ).toEqual({ addAssets: [], removeAssets: ["/old"] });
  expect(fileChanges([], [file("x", "uploading")]).addAssets).toEqual([]);
});

it("never sends the picture of this device", () => {
  expect(storedFileOf(a)).not.toHaveProperty("previewUrl");
});
