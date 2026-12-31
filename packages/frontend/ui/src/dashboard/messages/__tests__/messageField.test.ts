import { describe, expect, it } from "vitest";
import {
  attemptFor,
  createMessageId,
  draftKey,
  parseDraft,
  sendsOnKey,
  storedDraft,
} from "../messageField";

const file = (name: string) => ({ name, filePath: `/x/${name}` }) as any;

describe("sendsOnKey", () => {
  const enter = {
    key: "Enter",
    shiftKey: false,
    isComposing: false,
    hasTouchKeyboard: false,
  };
  it("sends with Enter on a computer only", () => {
    expect(sendsOnKey(enter)).toBe(true);
    expect(sendsOnKey({ ...enter, key: "a" })).toBe(false);
    expect(sendsOnKey({ ...enter, shiftKey: true })).toBe(false);
    expect(sendsOnKey({ ...enter, isComposing: true })).toBe(false);
    expect(sendsOnKey({ ...enter, hasTouchKeyboard: true })).toBe(false);
  });
});

describe("draft", () => {
  it("comes back as it was stored", () => {
    const draft = {
      text: "Zeile 1\nZeile 2",
      files: [file("dach.jpg")],
      attempt: { id: "1", content: "c" },
    };
    expect(parseDraft(storedDraft(draft))).toEqual(draft);
  });

  it("is not stored when empty and ignored when broken", () => {
    expect(storedDraft({ text: " \n", files: [] })).toBeNull();
    expect(storedDraft({ text: "", files: [file("a")] })).not.toBeNull();
    for (const broken of [null, "", "{", "null", "3", '{"files":[]}']) {
      expect(parseDraft(broken)).toBeNull();
    }
    expect(parseDraft('{"text":"a","files":[1,null],"attempt":5}')).toEqual({
      text: "a",
      files: [],
      attempt: null,
    });
  });

  it("belongs to one person and one conversation", () => {
    const keys = [draftKey("a", "1"), draftKey("a", "2"), draftKey("b", "1")];
    expect(new Set(keys).size).toBe(3);
  });
});

describe("attemptFor", () => {
  let next = 0;
  const createId = () => `id-${++next}`;

  it("keeps the id only while nothing changed", () => {
    const first = attemptFor(null, { text: "Hallo", files: [] }, createId);
    const again = attemptFor(first, { text: "Hallo", files: [] }, createId);
    expect(again).toBe(first);
    const changed = attemptFor(first, { text: "Hallo!", files: [] }, createId);
    expect(changed.id).not.toBe(first.id);
    const withFile = attemptFor(
      first,
      { text: "Hallo", files: [file("a")] },
      createId
    );
    expect(withFile.id).not.toBe(first.id);
  });

  it("makes ids the server accepts", () => {
    expect(createMessageId()).toMatch(/^[0-9a-f]{32}$/);
    expect(createMessageId()).not.toBe(createMessageId());
  });
});
