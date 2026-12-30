import { expect, it } from "vitest";
import FileAccess from "../../db/models/fileAccess";
import { countsAsAccess, fileAccessUpdate } from "../fileAccess";

it("counts a video once, not every part of it", () => {
  expect(countsAsAccess(null)).toBe(true);
  expect(countsAsAccess("bytes=0-")).toBe(true);
  expect(countsAsAccess("bytes=0-1048575")).toBe(true);
  expect(countsAsAccess("bytes=1048576-")).toBe(false);
});

it("keeps one entry per person, file and day for 90 days", () => {
  const { filter, update } = fileAccessUpdate({
    submitId: "0123456789abcdef01234567",
    dbUserId: "111111111111111111111111",
    kind: "vault",
    itemId: "222222222222222222222222",
    filePath: "/user-upload/a",
    fileName: "a.pdf",
    action: "view",
    // Already the next day in Austria.
    now: new Date("2027-01-04T23:30:00Z"),
  });
  expect(filter).toMatchObject({ day: "2027-01-05", action: "view" });
  expect(update.$inc).toEqual({ count: 1 });
  expect(update.$set.expiresAt).toEqual(new Date("2027-04-04T23:30:00Z"));

  const entry = new FileAccess({
    ...filter,
    ...update.$set,
    ...update.$setOnInsert,
  });
  expect(entry.validateSync()).toBeUndefined();
  expect(FileAccess.schema.indexes()).toContainEqual([
    { expiresAt: 1 },
    expect.objectContaining({ expireAfterSeconds: 0 }),
  ]);
});
