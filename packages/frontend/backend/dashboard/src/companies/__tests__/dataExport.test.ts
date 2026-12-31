import { Types } from "mongoose";
import { describe, expect, it } from "vitest";
import { DATA_AREAS, type TakenAlong, valuesAt } from "../dataAreas";
import {
  explanation,
  partText,
  sizeText,
  tableOf,
  withoutFields,
} from "../dataExport";

const names = {
  person: (id: string) => (id === "p1" ? "Anna Muster" : "Unbekannt"),
  project: () => "Dach Muster",
};

describe("a table", () => {
  const table = (columns: any, record: Record<string, unknown>) =>
    tableOf(columns, [record], names, valuesAt)
      .replace("\ufeff", "")
      .trimEnd()
      .split("\r\n")[1];

  it("reads like the dashboard", () => {
    expect(
      table(
        [
          ["day", "Tag"],
          ["at", "Am"],
          ["cents", "Euro", "euro"],
          ["by", "Von", "person"],
          ["submitId", "Projekt", "project"],
          ["state", "Stand", { open: "Offen" }],
          ["isOn", "Aktiv"],
          ["hours", "Stunden"],
          ["lines.name", "Zeilen"],
          ["gone.deep", "Nichts"],
        ],
        {
          day: "2027-03-01",
          at: new Date("2027-03-01T11:30:00Z"),
          cents: 123450,
          by: "p1",
          submitId: "x",
          state: "open",
          isOn: false,
          hours: 1.5,
          lines: [{ name: "Modul" }, { name: "Kabel" }],
        }
      )
    ).toBe(
      '01.03.2027;01.03.2027 12:30;1234,50;Anna Muster;Dach Muster;Offen;nein;1,5;"Modul; Kabel";'
    );
  });

  it("names the person whose rights were changed, not an id", () => {
    const changes = [{ key: "Status" }, { key: "6b362a673b20966eb22f2222" }];
    expect(
      table([["changes.key", "Geändert", "fieldOrPerson"]], { changes })
    ).toBe('"Status; Unbekannt"');
  });

  it("says what an invoice came to, also one that takes back", () => {
    const { columns } = DATA_AREAS.find(({ name }) => name === "Rechnungen")!
      .export as TakenAlong;
    const sums = columns.filter(([path]) => path === "content");
    const content = (unitCents: number) => ({
      lines: [{ unitCents, quantity: 2 }],
      deductions: [{ netCents: 10000, taxCents: 2000 }],
      tax: { rate: 20 },
    });
    expect(table(sums, { content: content(12345) })).toBe(
      "146,90;29,38;176,28"
    );
    expect(
      table(sums, { content: { ...content(-5000), deductions: [] } })
    ).toBe("-100,00;-20,00;-120,00");
  });

  it("never becomes a formula in Excel", () => {
    expect(table([["note", "Notiz"]], { note: "=1+1" })).toBe("'=1+1");
  });
});

describe("a record in full", () => {
  it("goes without what stays here, at every depth", () => {
    const _id = new Types.ObjectId();
    expect(
      withoutFields(
        {
          _id,
          tenantId: "firma",
          __v: 0,
          name: "Team",
          icsToken: "geheim",
          members: [{ userUid: _id, userAuthId: "clerk", rights: ["read"] }],
          pdf: { name: "x", secret: { deep: 1 } },
          file: { bytes: Buffer.from("x"), name: "y" },
        },
        ["icsToken", "pdf.secret"]
      )
    ).toEqual({
      _id,
      name: "Team",
      members: [{ userUid: _id, rights: ["read"] }],
      pdf: { name: "x" },
      file: { name: "y" },
    });
  });
});

it("the explanation says what is there, what is not, and for how long", () => {
  const text = explanation({
    company: "Holz Muster",
    at: new Date("2027-03-01T11:30:00Z"),
    areas: ["Projekte"],
    left: [{ name: "Mitteilungen", why: "Nur Hinweise." }],
    days: 7,
  });
  expect(text).toContain("Die Daten von Holz Muster");
  expect(text).toContain("- Projekte");
  expect(text).toContain("- Mitteilungen: Nur Hinweise.");
  expect(text).toContain("7 Tage");
});

it("sizes and amounts are for people", () => {
  expect(sizeText(200)).toBe("1 KB");
  expect(sizeText(13 * 1024 * 1024)).toBe("13 MB");
  expect(sizeText(1.55 * 1024 * 1024)).toBe("1,6 MB");
  expect(partText("records", 1)).toBe("Ein Eintrag");
  expect(partText("files", 2)).toBe("2 Dateien");
});
