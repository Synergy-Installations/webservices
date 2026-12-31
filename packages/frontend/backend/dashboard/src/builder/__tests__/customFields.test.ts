import { describe, expect, it } from "vitest";
import {
  type CustomField,
  fieldChanges,
  fieldPerson,
  fieldsFor,
  groupedFields,
  listFieldsOf,
  parseFieldSetup,
  parseValues,
  readFieldSetup,
  readValue,
  removedFields,
  typeErrors,
  valueText,
} from "../customFields";

const field = (over: Partial<CustomField> = {}): CustomField => ({
  id: "feld-1",
  target: "project",
  type: "text",
  label: "Zählernummer",
  help: "",
  required: false,
  group: "",
  unit: "",
  options: [],
  seenBy: ["office"],
  changedBy: ["office"],
  onCard: false,
  inFilter: false,
  inSearch: false,
  isRetired: false,
  ...over,
});
const roof = field({
  id: "dach",
  type: "choice",
  label: "Dach",
  options: [
    { id: "ziegel", label: "Ziegel", isRetired: false },
    { id: "blech", label: "Blech", isRetired: true },
  ],
  seenBy: ["office", "crew", "customer"],
  changedBy: ["office", "customer"],
  onCard: true,
  inFilter: true,
  inSearch: true,
});
const errorsOf = (fields: unknown[]) => {
  const parsed = parseFieldSetup({ fields });
  return "errors" in parsed ? parsed.errors : null;
};

describe("the description of the fields", () => {
  it("reads whatever is stored and leaves out what makes no sense", () => {
    expect(readFieldSetup(null)).toEqual({ fields: [] });
    expect(
      readFieldSetup({
        fields: [field(), field(), { id: "x" }, "y", field({ id: "UP" })],
      }).fields
    ).toEqual([field()]);
  });

  it("is refused with a sentence at the field", () => {
    expect(errorsOf([field({ label: " " })])).toEqual({
      "feld-1.label": "Bitte einen Namen eintragen.",
    });
    expect(
      errorsOf([field(), field({ id: "feld-2", label: "zählernummer" })])
    ).toEqual({ "feld-2.label": "Diesen Namen gibt es schon." });
    expect(errorsOf([field({ type: "choice", id: "wahl" })])).toEqual({
      "wahl.options": "Bitte mindestens eine Auswahl.",
    });
    expect(errorsOf([field({ id: "a.b" })])).toHaveProperty("fields");
  });

  it("the same name is fine for another place or a deleted field", () => {
    expect(
      errorsOf([
        field(),
        field({ id: "feld-2", target: "step" }),
        field({ id: "feld-3", isRetired: true }),
      ])
    ).toBeNull();
  });

  it("only who sees a field can fill it in, and only projects are listed", () => {
    const parsed = parseFieldSetup({
      fields: [
        field({
          target: "step",
          seenBy: ["crew"],
          changedBy: ["crew", "customer"],
          onCard: true,
          inSearch: true,
        }),
      ],
    });
    expect("value" in parsed && parsed.value.fields[0]).toMatchObject({
      changedBy: ["crew"],
      onCard: false,
      inSearch: false,
    });
  });

  it("keeps the type of a field", () => {
    const before = { fields: [field()] };
    expect(typeErrors(before, { fields: [field({ type: "date" })] })).toEqual({
      "feld-1.type": expect.any(String),
    });
    expect(
      typeErrors(before, { fields: [field({ label: "Neu" })] })
    ).toBeNull();
  });

  it("says what changed, and what is gone for good", () => {
    const before = { fields: [field(), roof] };
    const after = { fields: [field({ isRetired: true })] };
    expect(fieldChanges(before, before)).toEqual([]);
    expect(removedFields(before, after)).toEqual([roof]);
    expect(fieldChanges(before, after)).toEqual([
      {
        key: "Zählernummer",
        before: "Projekt, Text · sichtbar: Büro · änderbar: Büro",
        after: "gelöscht, die Werte bleiben",
      },
      {
        key: "Dach",
        before: expect.stringContaining("Auswahl: Ziegel"),
        after: "endgültig entfernt, mit allen Werten",
      },
    ]);
  });
});

describe("values", () => {
  const all = [
    field({ id: "text" }),
    field({ id: "zahl", type: "number", unit: "kWp" }),
    field({ id: "tag", type: "date" }),
    field({ id: "ja", type: "yesNo" }),
    field({ id: "link", type: "link" }),
    field({ id: "datei", type: "file" }),
    field({ id: "muss", required: true }),
    roof,
  ];
  const parse = (input: object, person: "admin" | "office" | "customer") =>
    parseValues(all, person, input, (path) => path.startsWith("/eigene/"));

  it("are checked against the description", () => {
    expect(
      parse(
        {
          text: "  A1 ",
          zahl: "12,5",
          tag: "2027-03-01",
          ja: false,
          link: "example.com/plan",
          datei: [{ name: "Plan.pdf", filePath: "/eigene/plan.pdf" }],
          dach: "ziegel",
        },
        "admin"
      )
    ).toEqual({
      values: {
        text: "A1",
        zahl: 12.5,
        tag: "2027-03-01",
        ja: false,
        link: "example.com/plan",
        datei: [{ name: "Plan.pdf", filePath: "/eigene/plan.pdf" }],
        dach: "ziegel",
      },
    });
    const wrong = parse(
      {
        zahl: "viel",
        tag: "2027-02-30",
        ja: "ja",
        link: "javascript:alert(1)",
        datei: [{ name: "Fremd.pdf", filePath: "/fremd/plan.pdf" }],
        dach: "stroh",
        muss: "",
      },
      "admin"
    );
    expect("errors" in wrong && Object.keys(wrong.errors).sort()).toEqual([
      "dach",
      "datei",
      "ja",
      "link",
      "muss",
      "tag",
      "zahl",
    ]);
  });

  it("nobody changes what is not meant for them", () => {
    expect(parse({ dach: "ziegel" }, "customer")).toEqual({
      values: { dach: "ziegel" },
    });
    expect(parse({ text: "x" }, "customer")).toHaveProperty("errors.text");
    expect(parse({ unbekannt: "x" }, "admin")).toHaveProperty(
      "errors.unbekannt"
    );
  });

  it("are read by the description of today", () => {
    expect(readValue(field({ type: "number" }), "12")).toBeNull();
    // Taken away from the list, but still what somebody chose.
    expect(valueText(roof, "blech")).toBe("Blech");
    expect(valueText(roof, "stroh")).toBe("");
    expect(valueText(field({ type: "number", unit: "kWp" }), 1234.5)).toBe(
      `${new Intl.NumberFormat("de-AT").format(1234.5)} kWp`
    );
    expect(valueText(field({ type: "date" }), "2027-03-01")).toBe("01.03.2027");
    expect(valueText(field({ type: "yesNo" }), false)).toBe("Nein");
  });
});

describe("who sees what", () => {
  const setup = {
    fields: [field(), roof, field({ id: "alt", isRetired: true })],
  };
  const ids = (person: Parameters<typeof fieldsFor>[2]) =>
    fieldsFor(setup, "project", person).map(({ id }) => id);

  it("by role; guests like customers, deleted fields nobody", () => {
    expect(ids("admin")).toEqual(["feld-1", "dach"]);
    expect(ids("office")).toEqual(["feld-1", "dach"]);
    expect(ids(fieldPerson("crew", false))).toEqual(["dach"]);
    expect(ids(fieldPerson("guest", false))).toEqual(["dach"]);
    expect(fieldPerson("office", true)).toBe("admin");
  });

  it("the list only gets what it shows", () => {
    expect(listFieldsOf([field(), roof], { "feld-1": "geheim" })).toBeNull();
    expect(
      listFieldsOf([field(), roof], { "feld-1": "geheim", dach: "ziegel" })
    ).toEqual({
      card: [{ label: "Dach", text: "Ziegel" }],
      filter: [{ id: '["dach","Ziegel"]', group: "Dach", label: "Ziegel" }],
      search: "Ziegel",
    });
  });

  it("groups by heading", () => {
    expect(
      groupedFields([
        field({ id: "a", group: "Technik" }),
        field({ id: "b" }),
        field({ id: "c", group: "Technik" }),
      ]).map(({ title, fields }) => [title, fields.map(({ id }) => id)])
    ).toEqual([
      ["Technik", ["a", "c"]],
      ["Weitere Angaben", ["b"]],
    ]);
  });
});
