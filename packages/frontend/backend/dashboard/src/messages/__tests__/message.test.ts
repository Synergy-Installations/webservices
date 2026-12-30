import { describe, expect, it } from "vitest";
import { canDeleteMessage, messageText, pickClientId } from "../message";

describe("messageText", () => {
  const photo = { type: "image/jpeg" };
  it("is the text, or what came without one", () => {
    expect(messageText({ message: "Hallo", assets: [photo] })).toBe("Hallo");
    expect(messageText({ message: "", assets: [photo] })).toBe("Foto gesendet");
    expect(messageText({ message: "", assets: [photo, photo] })).toBe(
      "2 Fotos gesendet"
    );
    expect(messageText({ assets: [{ type: "application/pdf" }] })).toBe(
      "Datei gesendet"
    );
    expect(messageText({ assets: [photo, {}] })).toBe("2 Dateien gesendet");
    expect(messageText({ message: null, assets: null })).toBe("");
  });
});

describe("canDeleteMessage", () => {
  const me = { dbUserId: "a", isAdmin: false };
  it("allows the own message, admins any, nobody twice", () => {
    expect(canDeleteMessage(me, { sentByUserId: "a" })).toBe(true);
    expect(canDeleteMessage(me, { sentByUserId: "b" })).toBe(false);
    expect(canDeleteMessage({ ...me, isAdmin: true }, {})).toBe(true);
    expect(
      canDeleteMessage(
        { ...me, isAdmin: true },
        { sentByUserId: "a", deletedAt: new Date() }
      )
    ).toBe(false);
  });

  it("does not match a missing sender with a missing user", () => {
    expect(canDeleteMessage({ dbUserId: "", isAdmin: false }, {})).toBe(false);
    expect(
      canDeleteMessage({ dbUserId: "", isAdmin: false }, { sentByUserId: "" })
    ).toBe(false);
  });
});

describe("pickClientId", () => {
  it("takes only something that looks like an id", () => {
    expect(pickClientId("0123456789abcdef")).toBe("0123456789abcdef");
    for (const other of [undefined, null, 7, "", "kurz", { $gt: "" }]) {
      expect(pickClientId(other)).toBeNull();
    }
    expect(pickClientId("x".repeat(65))).toBeNull();
  });
});
