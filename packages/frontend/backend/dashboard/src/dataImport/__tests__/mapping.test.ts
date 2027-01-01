import { describe, expect, it } from "vitest";
import { guessMapping, mapColumns, parseMapping, toRemember } from "../mapping";
import { type FieldKey, IMPORT_FIELDS, TARGET_KEYS } from "../targets";
import { readDay, readMoney, readYes, wordKey } from "../values";

const guess = (
  columns: string[],
  row: string[] = [],
  name = "liste.xlsx",
  memory: Parameters<typeof guessMapping>[2] = []
) =>
  guessMapping(
    {
      columns,
      samples: columns.map((_, at) => (row[at] ? [row[at]] : [])),
      name,
    },
    TARGET_KEYS,
    memory
  );

describe("Werte aus Listen", () => {
  it.each([
    ["03.02.2027", "2027-02-03"],
    ["3.2.27", "2027-02-03"],
    ["3. 2. 2027", "2027-02-03"],
    ["2027-02-03", "2027-02-03"],
    ["3. Februar 2027", "2027-02-03"],
    ["3. Feber 2027", "2027-02-03"],
    ["15. Jänner 2027", "2027-01-15"],
    ["1. März 27", "2027-03-01"],
    ["Mi, 03.02.2027 08:00", "2027-02-03"],
    ["31.02.2027", null],
    ["demnächst", null],
    ["KW 7", null],
  ])("Tag „%s“", (text, day) => expect(readDay(text)).toBe(day));

  it.each([
    ["1.234,56", 123456],
    ["€ 1.234,56", 123456],
    ["1.234,56 €", 123456],
    ["50,-", 5000],
    ["1200", 120000],
    ["-12,50", -1250],
    ["auf Anfrage", null],
  ])("Betrag „%s“", (text, cents) => expect(readMoney(text)).toBe(cents));

  it("liest Ja und Nein", () => {
    expect(readYes("x")).toBe(true);
    expect(readYes("")).toBe(false);
    expect(readYes("vielleicht")).toBeNull();
    expect(wordKey("  In-Arbeit ")).toBe("in arbeit");
  });
});

describe("Spalten zuordnen", () => {
  it("erkennt eine Kundenliste", () => {
    const { targets, mapping } = guess([
      "Kunden-Nr.",
      "Vorname",
      "Nachname",
      "Firma",
      "E-Mail",
      "Telefon",
      "Straße",
      "PLZ",
      "Ort",
      "Bemerkung",
    ]);
    expect(targets).toEqual(["contact"]);
    expect(mapping).toEqual([
      null,
      "contact.firstName",
      "contact.lastName",
      "contact.companyName",
      "contact.email",
      "contact.phone",
      "contact.street",
      "contact.postalCode",
      "contact.city",
      "contact.note",
    ]);
  });

  it("macht aus einer Zeile Kunde und Projekt", () => {
    const { targets, mapping } = guess([
      "Kunde",
      "Projekt",
      "Projektstatus",
      "Gewerk",
      "E-Mail",
    ]);
    expect(targets).toEqual(["contact", "project"]);
    expect(mapping).toEqual([
      "contact.name",
      "project.title",
      "project.step",
      "project.service",
      "contact.email",
    ]);
  });

  it("hält den Projektleiter nicht für das Projekt", () => {
    const { mapping } = guess([
      "Projektleiter",
      "Projekt-Nr.",
      "Projektname",
      "Kunde",
    ]);
    expect(mapping.slice(0, 3)).toEqual([null, null, "project.title"]);
  });

  it("erkennt Preisliste, Termine, Aufgaben und offene Rechnungen", () => {
    expect(
      guess(
        ["Art.-Nr.", "Bezeichnung", "EK-Preis", "Einheit"],
        [],
        "Preisliste.csv"
      ).targets
    ).toEqual(["article"]);
    expect(guess(["Kunde", "Montagebeginn", "Team"]).targets).toEqual([
      "booking",
    ]);
    expect(guess(["Aufgabe", "Zuständig", "Erledigen bis"]).targets).toEqual([
      "task",
    ]);
    const open = guess([
      "Rechnungsnummer",
      "Rechnungsdatum",
      "Kunde",
      "Fällig am",
      "Offener Betrag",
    ]);
    expect(open.targets).toEqual(["contact", "project", "invoice"]);
    expect(open.mapping).toEqual([
      "invoice.number",
      "invoice.day",
      "contact.name",
      "invoice.due",
      "invoice.open",
    ]);
  });

  it("glaubt der Überschrift nicht, wenn die Zellen etwas anderes sagen", () => {
    const { mapping } = mapColumns(
      {
        columns: ["Telefon", "Kontakt"],
        samples: [["anna@example.com", "max@example.com"], ["0660 1234567"]],
      },
      ["contact"]
    );
    expect(mapping[0]).toBe("contact.email");
  });

  it("erkennt E-Mail und Telefon am Inhalt", () => {
    const { mapping, by } = mapColumns(
      {
        columns: ["Spalte A", "Spalte B", "Spalte C"],
        samples: [["Anna Muster"], ["anna@example.com"], ["0660 1234567"]],
      },
      ["contact"]
    );
    expect(mapping).toEqual([null, "contact.email", "contact.phone"]);
    expect(by[1]).toBe("content");
  });

  it("merkt sich, was die Firma gewählt hat", () => {
    const columns = ["Bez.", "Wer", "Ort"];
    const chosen: (FieldKey | null)[] = ["project.title", "contact.name", null];
    const headings = toRemember(columns, chosen);
    expect(headings).toEqual({ bez: "project.title", wer: "contact.name" });
    const again = guess(["Wer", "Neu", "Bez."], [], "x.csv", [
      { headings, targets: ["contact", "project"] },
    ]);
    expect(again.mapping).toEqual(["contact.name", null, "project.title"]);
    expect(again.by[0]).toBe("memory");
    expect(again.targets).toEqual(["contact", "project"]);
  });
});

describe("Gewählte Zuordnung", () => {
  it("lässt nichts Fremdes und nichts zweimal zu", () => {
    expect(
      parseMapping(
        { targets: ["contact"], mapping: ["contact.email", "article.price"] },
        2,
        TARGET_KEYS
      )
    ).toEqual({ targets: ["contact"], mapping: ["contact.email", null] });
    expect(
      parseMapping(
        { targets: ["contact"], mapping: ["contact.email", "contact.email"] },
        2,
        TARGET_KEYS
      )
    ).toEqual({ error: "„E-Mail“ ist zweimal gewählt." });
    expect(
      parseMapping({ targets: ["article"], mapping: [] }, 0, ["contact"])
    ).toHaveProperty("error");
    expect(
      parseMapping(
        { targets: ["__proto__"], mapping: ["constructor"] },
        1,
        TARGET_KEYS
      )
    ).toEqual({
      targets: [],
      mapping: [null],
    });
  });
  it("hat für jedes Feld eine Bezeichnung", () => {
    const labels = Object.values(IMPORT_FIELDS).map(({ label }) => label);
    expect(new Set(labels).size).toBe(labels.length);
  });
});

describe("a number of the customer", () => {
  it("is no name, however it is shortened", () => {
    for (const heading of [
      "Kundennr",
      "Kundennr.",
      "Kunden-Nr.",
      "Kundennummer",
    ]) {
      const { mapping } = guessMapping(
        {
          name: "Kunden",
          columns: [heading, "Vorname", "Nachname"],
          samples: [["1001"], ["Herta"], ["Hofer"]],
        },
        ["contact"],
        []
      );
      expect(mapping[0]).toBeNull();
    }
  });
});
