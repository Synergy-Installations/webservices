import { describe, expect, it } from "vitest";
import {
  Author,
  canEditContent,
  CLAUDE,
  editDraft,
  markSent,
  newDraft,
  nextVersion,
  personAuthor,
  Release,
  releaseChange,
  releaseDraft,
  ReleaseResult,
  withdraw,
} from "../release";

const ANNA = personAuthor({ dbUserId: "anna" });
const BEN = personAuthor({ dbUserId: "ben" });
const NOW = new Date("2027-01-04T09:00:00Z");

const ok = (result: ReleaseResult): Release => {
  if ("error" in result) throw new Error(result.error);
  return result.release;
};
const refused = { error: expect.any(String) };

const released = ok(releaseDraft(newDraft(ANNA), ANNA, false, NOW));
const sent = ok(markSent(released, BEN, NOW));
const withdrawn = ok(withdraw(sent, ANNA, NOW));

describe("from draft to withdrawn", () => {
  it("notes who and when at every step", () => {
    expect(released).toMatchObject({
      state: "released",
      version: 1,
      released: { by: ANNA, at: NOW },
      sent: null,
    });
    expect(sent).toMatchObject({
      state: "sent",
      released: { by: ANNA },
      sent: { by: BEN, at: NOW },
    });
    expect(withdrawn).toMatchObject({
      state: "withdrawn",
      sent: { by: BEN },
      withdrawn: { by: ANNA, at: NOW },
    });
  });

  it("goes only one way", () => {
    const draft = newDraft(ANNA);
    expect(markSent(draft, ANNA)).toEqual(refused);
    expect(withdraw(draft, ANNA)).toEqual(refused);
    expect(releaseDraft(released, ANNA, false)).toEqual(refused);
    expect(releaseDraft(withdrawn, ANNA, false)).toEqual(refused);
    expect(markSent(sent, ANNA)).toEqual(refused);
    expect(markSent(withdrawn, ANNA)).toEqual(refused);
    expect(withdraw(withdrawn, ANNA)).toEqual(refused);
  });
});

describe("what was released", () => {
  it("never changes again", () => {
    for (const release of [released, sent, withdrawn]) {
      expect(canEditContent(release)).toBe(false);
      expect(editDraft(release, ANNA)).toEqual(refused);
    }
  });

  it("gets a new version, which starts from the beginning", () => {
    expect(ok(nextVersion(sent, BEN))).toEqual({
      ...newDraft(BEN),
      version: 2,
    });
    expect(sent.state).toBe("sent");
    expect(nextVersion(newDraft(ANNA), ANNA)).toEqual(refused);
  });
});

describe("who may release", () => {
  const others: Author[] = [
    CLAUDE,
    { kind: "service", name: "Server" },
    { kind: "person", userId: "" },
  ];

  it.each(others)("never %j", (author) => {
    expect(releaseDraft(newDraft(ANNA), author, false)).toEqual(refused);
    expect(markSent(released, author)).toEqual(refused);
    expect(withdraw(released, author)).toEqual(refused);
  });

  it("a person for what Claude wrote, also with a second person needed", () => {
    expect(ok(releaseDraft(newDraft(CLAUDE), ANNA, true)).state).toBe(
      "released"
    );
  });

  it("with a second person needed, nobody who wrote in it", () => {
    const draft = ok(editDraft(newDraft(ANNA), BEN));
    expect(draft.writtenBy).toEqual([ANNA, BEN]);
    expect(releaseDraft(draft, ANNA, true)).toEqual(refused);
    expect(releaseDraft(draft, BEN, true)).toEqual(refused);
    const carla = personAuthor({ dbUserId: "carla" });
    expect(ok(releaseDraft(draft, carla, true)).released?.by).toEqual(carla);
    expect(ok(releaseDraft(draft, BEN, false)).state).toBe("released");
  });

  it("lists everyone who wrote once", () => {
    const draft = ok(editDraft(ok(editDraft(newDraft(CLAUDE), ANNA)), ANNA));
    expect(draft.writtenBy).toEqual([CLAUDE, ANNA]);
  });
});

it("is ready for the Änderungsprotokoll", () => {
  expect(releaseChange(released, sent)).toEqual({
    key: "Fassung 1",
    before: "Freigegeben",
    after: "Gesendet",
  });
  expect(releaseChange(sent, ok(nextVersion(sent, ANNA)))).toEqual({
    key: "Fassung 2",
    before: null,
    after: "Entwurf",
  });
});
