import { describe, expect, it } from "vitest";
import { notesOnlyPdf } from "../../db/models/signedDocument";
import {
  acceptanceContent,
  type AcceptanceInput,
  parseAcceptance,
  signingProblems,
} from "../acceptance";
import { extraServiceContent } from "../extraServiceContent";
import { momentText, signedBody, signedFilename } from "../signedPage";
import { checksumOf } from "../signatureStore";
import {
  contentText,
  isDrawn,
  parseSigning,
  readStrokes,
  signaturePicture,
  strokePath,
} from "../signatures";

const SUBMIT = "00000000000000000000000a";
const ABOUT = {
  submitId: SUBMIT,
  kind: "acceptance",
  itemId: "00000000000000000000000b",
} as const;
const DRAWN = [[100, 100, 400, 200, 600, 120]];

const input = (over: Partial<AcceptanceInput> = {}): AcceptanceInput => ({
  day: "2026-12-01",
  place: "Musterweg 1, 1010 Wien",
  people: "Eva Muster",
  scope: "Anlage mit 10 kWp",
  result: "accepted",
  remarks: "",
  defects: [],
  ...over,
});
const defect = (over = {}) => ({
  id: "abc123",
  text: "Kabel hängt",
  dueDate: "2026-12-20",
  photos: [],
  ...over,
});

describe("the drawing", () => {
  it("only whole numbers inside the field get onto a page", () => {
    expect(readStrokes(DRAWN)).toEqual(DRAWN);
    for (const bad of [
      "x",
      [[1]],
      [[]],
      [[1, 2, 1001, 2]],
      [[1, 361]],
      [[-1, 2]],
      [[1.5, 2]],
      [['"/><script>', 2]],
      Array.from({ length: 201 }, () => [1, 2]),
      [Array.from({ length: 12_002 }, () => 1)],
    ]) {
      expect(readStrokes(bad), JSON.stringify(bad).slice(0, 40)).toBeNull();
    }
  });

  it("a dot is no signature", () => {
    expect(isDrawn([])).toBe(false);
    expect(isDrawn([[5, 5, 6, 6]])).toBe(false);
    expect(isDrawn(DRAWN)).toBe(true);
  });

  it("becomes a picture that is part of the page", () => {
    expect(strokePath([1, 2])).toBe("M1 2l1 0");
    const picture = signaturePicture(DRAWN);
    expect(picture).toMatch(/^data:image\/svg\+xml;base64,[A-Za-z0-9+/=]+$/);
    expect(atob(picture.split(",")[1])).toContain(
      'd="M100 100L400 200 600 120"'
    );
  });

  it("everybody who has to sign needs a name and a drawing", () => {
    const customer = {
      side: "customer",
      name: " Eva  Muster ",
      strokes: DRAWN,
    };
    const company = { side: "company", name: "Max", strokes: [[1, 1]] };
    expect(
      parseSigning(
        { hash: "h", place: "Wien", signatures: [customer] },
        "extraService"
      )
    ).toEqual({
      value: {
        hash: "h",
        place: "Wien",
        signatures: [{ side: "customer", name: "Eva Muster", strokes: DRAWN }],
      },
    });
    expect(
      parseSigning({ hash: "h", signatures: [customer, company] }, "acceptance")
    ).toEqual({
      errors: {
        place: "Bitte den Ort eintragen.",
        company: "Bitte im Feld unterschreiben.",
      },
    });
    expect(parseSigning(null, "acceptance")).toMatchObject({
      errors: { customer: "Bitte den Namen eintragen." },
    });
  });
});

describe("the Abnahmeprotokoll", () => {
  it("reads what is typed and drops empty rows and foreign photos", () => {
    const own = `/user-upload/dashboard/${SUBMIT}/a.jpg`;
    const other = "/user-upload/dashboard/00000000000000000000000c/b.jpg";
    const file = (filePath: string) => ({
      name: "Foto.jpg",
      filePath,
      type: "image/jpeg",
    });
    const parsed = parseAcceptance(
      {
        ...input({ result: "withDefects" }),
        defects: [
          defect({ photos: [file(own), file(other)] }),
          { id: "leer00", text: " ", photos: [] },
        ],
      },
      SUBMIT
    );
    expect(parsed).toMatchObject({
      value: { defects: [{ id: "abc123", photos: [{ filePath: own }] }] },
    });
    expect((parsed as any).value.defects).toHaveLength(1);
    expect((parsed as any).value.defects[0].photos).toHaveLength(1);
  });

  it("names what is wrong", () => {
    expect(parseAcceptance({ day: "2999-01-01" }, SUBMIT)).toMatchObject({
      errors: { day: "Der Tag liegt in der Zukunft." },
    });
    expect(
      parseAcceptance({ ...input(), defects: [defect(), defect()] }, SUBMIT)
    ).toHaveProperty("errors.defects");
  });

  it("can only be signed when it says what came out", () => {
    expect(signingProblems(input())).toEqual({});
    expect(signingProblems(input({ scope: "", result: null }))).toEqual({
      scope: expect.any(String),
      result: expect.any(String),
    });
    expect(signingProblems(input({ defects: [defect()] }))).toHaveProperty(
      "result"
    );
    expect(signingProblems(input({ result: "withDefects" }))).toHaveProperty(
      "result"
    );
    expect(
      signingProblems(input({ result: "withDefects", defects: [defect()] }))
    ).toEqual({});
  });
});

describe("what is signed", () => {
  const content = acceptanceContent(
    input({ result: "withDefects", defects: [defect()] }),
    { project: "Dach Muster", customer: "Eva <Muster>" },
    "Beide haben es angesehen."
  );

  it("one changed letter gives another checksum", () => {
    const checksum = checksumOf(content, ABOUT);
    expect(checksum).toMatch(/^[0-9a-f]{64}$/);
    expect(checksumOf(structuredClone(content), ABOUT)).toBe(checksum);
    expect(checksumOf({ ...content, statement: "Beide" }, ABOUT)).not.toBe(
      checksum
    );
    expect(checksumOf(content, { ...ABOUT, itemId: SUBMIT })).not.toBe(
      checksum
    );
    // Moving a text from one field into the next is a change too.
    expect(contentText({ ...content, title: "", parts: [] }, ABOUT)).not.toBe(
      contentText({ ...content, facts: [], parts: [] }, ABOUT)
    );
  });

  it("the paper shows content, names, place, time and the checksum", () => {
    const html = signedBody({
      content,
      signatures: [
        { side: "customer", name: "Eva <b>", strokes: DRAWN },
        { side: "company", name: "Max Muster", strokes: DRAWN },
      ],
      place: "Wien",
      signedAt: "2026-12-01T13:05:00Z",
      hash: "f".repeat(64),
    }).toString();
    for (const part of [
      "Mangel 1, zu beheben bis 20.12.2026",
      "Kabel hängt",
      "Eva &lt;b&gt;",
      "Max Muster",
      "Wien, 01.12.2026, 14:05 Uhr",
      "einfache elektronische Unterschrift",
      "f".repeat(64),
    ]) {
      expect(html).toContain(part);
    }
    expect(html.match(/data:image\/svg\+xml/g)).toHaveLength(2);
    const jpeg = `data:image/jpeg;base64,${btoa("x")}`;
    const signed = {
      content,
      signatures: [],
      place: "",
      signedAt: 0,
      hash: "",
    };
    const pictures = [
      { name: "a.jpg", dataUri: jpeg },
      { name: "b.heic", dataUri: null },
    ];
    const withPhotos = signedBody(signed as any, [pictures]).toString();
    expect(withPhotos).toContain(jpeg);
    expect(withPhotos).toContain("Foto „b.heic“: im Dashboard zu sehen.");
    expect(momentText("2026-06-01T10:00:00Z")).toBe("01.06.2026, 12:00 Uhr");
    expect(signedFilename({ content })).toBe(
      "abnahmeprotokoll-vom-01-12-2026.pdf"
    );
  });

  it("a Zusatzleistung has no price on it", () => {
    const service = {
      _id: "x",
      day: "2026-12-01",
      what: "Kabelkanal",
      persons: 2,
      hours: 1.5,
      material: "12 m Kabel",
      km: 10,
      performedBy: "Max",
      photos: [],
      createdBy: "u",
      state: "checked",
      reason: "",
      price: { cents: 12_300, source: "", assumed: false, asOf: "" },
      sharedAt: null,
      confirmed: null,
    } as any;
    const text = JSON.stringify(
      extraServiceContent(service, { project: "P", customer: "" }, "Ja.")
    );
    expect(text).toContain("Kabelkanal");
    expect(text).toContain("12 m Kabel");
    expect(text).not.toMatch(/123|12300|Kunde/);
  });

  it("afterwards only the PDF can be noted", () => {
    expect(notesOnlyPdf({ $set: { pdf: {} } })).toBe(true);
    for (const update of [
      null,
      { $set: { place: "x" } },
      { $set: { pdf: {}, hash: "x" } },
      { $unset: { pdf: 1 } },
      { $set: { pdf: {} }, $push: { signatures: {} } },
    ]) {
      expect(notesOnlyPdf(update)).toBe(false);
    }
  });
});
