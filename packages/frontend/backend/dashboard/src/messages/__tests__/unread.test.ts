import { describe, expect, it } from "vitest";
import { countUnread, readUpTo, unreadLabel, unreadSince } from "../unread";

const at = (minute: number) => new Date(Date.UTC(2026, 0, 10, 8, minute));

describe("countUnread", () => {
  const messages = [
    { submitId: "A", chatId: "c1", createdAt: at(1) },
    { submitId: "A", chatId: "c1", createdAt: at(5) },
    // A message of a step has a `chatId` of its own that leads nowhere.
    { submitId: "A", stepId: "s1", chatId: "x", createdAt: at(2) },
    { submitId: "B", chatId: "c2", createdAt: at(3) },
  ];

  it("counts by Anfrage and place what is newer than the last visit", () => {
    expect(
      countUnread(messages, [{ placeId: "c1", readAt: at(1) }], null)
    ).toEqual({
      A: { chats: 1, steps: 1, places: { c1: 1, s1: 1 } },
      B: { chats: 1, steps: 0, places: { c2: 1 } },
    });
  });

  it("leaves out Anfragen where everything is read", () => {
    const reads = ["c1", "s1", "c2"].map((placeId) => ({
      placeId,
      readAt: at(5).toISOString(),
    }));
    expect(countUnread(messages, reads, null)).toEqual({});
  });

  it("says nothing about places the person may not read", () => {
    expect(countUnread(messages, [], new Set(["c2"]))).toEqual({
      B: { chats: 1, steps: 0, places: { c2: 1 } },
    });
  });
});

describe("readUpTo", () => {
  it("never marks messages of the future as read", () => {
    expect(readUpTo(at(3).toISOString(), at(9))).toEqual(at(3));
    expect(readUpTo(at(30).toISOString(), at(9))).toEqual(at(9));
    expect(readUpTo("gestern", at(9))).toBeNull();
    expect(readUpTo({ $gt: 0 }, at(9))).toBeNull();
  });
});

it("looks back 30 days and names the number", () => {
  expect(unreadSince(new Date("2026-03-31T00:00:00Z"))).toEqual(
    new Date("2026-03-01T00:00:00Z")
  );
  expect([unreadLabel(1), unreadLabel(3)]).toEqual([
    "1 neue Nachricht",
    "3 neue Nachrichten",
  ]);
});
