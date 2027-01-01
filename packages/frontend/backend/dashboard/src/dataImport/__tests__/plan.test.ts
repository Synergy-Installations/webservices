import { describe, expect, it } from "vitest";
import { EMPTY_CONTACT } from "../../daily/contacts";
import { guessMapping } from "../mapping";
import {
  type Known,
  openQuestionsOf,
  obstaclesOf,
  planImport,
  previewOf,
  type PieceRow,
  type PlanInput,
} from "../plan";
import { countRows, countTargets } from "../plan";
import type { ImportTable } from "../run";
import { type ImportTarget, TARGET_KEYS } from "../targets";

const NOTHING: Known = {
  contacts: [],
  projects: [],
  articles: [],
  dealers: [],
  services: [{ key: "pv", name: "Photovoltaik" }],
  steps: ["Angebot", "Montage"],
  teams: [
    { key: "team1", name: "Team Nord" },
    { key: "team2", name: "Team Süd" },
  ],
  people: [{ key: "user1", name: "Eva Muster", email: "eva@example.com" }],
  invoiceNumbers: [],
  bookedProjects: [],
  busyDays: [],
  isWorkday: (day) =>
    ![0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay()),
  hasContacts: true,
};

const person = (firstName: string, lastName: string, more = {}) => ({
  ...EMPTY_CONTACT,
  firstName,
  lastName,
  ...more,
});

function list(
  columns: string[],
  rows: string[][],
  { id = "t1", name = "liste.xlsx", ...more }: Partial<ImportTable> = {}
): PlanInput["tables"][number] {
  const { targets, mapping, by } = guessMapping(
    {
      columns,
      samples: columns.map((_, at) =>
        rows.map((row) => row[at]).filter(Boolean)
      ),
      name,
    },
    TARGET_KEYS
  );
  return {
    table: {
      id,
      name,
      columns,
      rows: rows.length,
      samples: [],
      isOn: true,
      targets,
      mapping,
      by,
      words: {},
      options: {
        duplicates: "suggest",
        tag: "",
        partnerId: null,
        goodsGroup: "electrical",
        group: "material",
        unit: "piece",
        priceDay: "2027-01-01",
        teamId: null,
      },
      ...more,
    } as ImportTable,
    rows: rows.map((cells, index): PieceRow => ({ n: index + 2, cells })),
  };
}

const plan = (
  tables: PlanInput["tables"] | PlanInput["tables"][number],
  known: Partial<Known> = {}
) =>
  planImport({
    tables: Array.isArray(tables) ? tables : [tables],
    known: { ...NOTHING, ...known },
    makeId: (table, row, target) => `${target}-${table}-${row}`,
  });
const rowsOf = (...args: Parameters<typeof plan>) =>
  plan(...args).flatMap(({ rows }) => rows);

const CUSTOMERS = ["Vorname", "Nachname", "E-Mail", "Telefon"];

describe("Kunden", () => {
  it("legt neue an und ergänzt bekannte", () => {
    const rows = rowsOf(
      list(CUSTOMERS, [
        ["Anna", "Muster", "anna@example.com", "0660 1111111"],
        ["Max", "Beispiel", "", ""],
        ["", "", "", ""],
      ]),
      {
        contacts: [
          {
            _id: "c1",
            contact: person("Anna", "Muster", { emails: ["anna@example.com"] }),
          },
        ],
      }
    );
    expect(rows.map(({ state }) => state)).toEqual(["added", "new", "skipped"]);
    expect(rows[0].twin).toMatchObject({ by: "email", suggestion: "add" });
    expect(rows[0].parts).toMatchObject([{ does: "change", id: "c1" }]);
  });

  it("macht beim zweiten Mal nichts doppelt", () => {
    const first = list(CUSTOMERS, [
      ["Anna", "Muster", "anna@example.com", "0660 1111111"],
    ]);
    const made = rowsOf(first)[0].parts[0];
    const again = rowsOf(first, {
      contacts: [{ _id: "c1", contact: (made as any).data }],
    });
    expect(again[0].state).toBe("same");
    expect(countTargets([{ table: first.table, rows: again }])).toEqual({});
  });

  it("erkennt denselben Kunden in zwei Zeilen", () => {
    const rows = rowsOf(
      list(CUSTOMERS, [
        ["Anna", "Muster", "anna@example.com", ""],
        ["Anna", "Muster", "anna@example.com", "0660 1111111"],
      ])
    );
    expect(rows[1].parts).toMatchObject([
      { does: "change", id: "contact-t1-2" },
    ]);
  });

  it("schlägt bei gleichem Namen und anderer Adresse einen neuen vor", () => {
    const known = {
      contacts: [
        {
          _id: "c1",
          contact: person("Anna", "Huber", { emails: ["a.huber@example.com"] }),
        },
      ],
    };
    const row = ["Anna", "Huber", "huber2@example.com", ""];
    expect(rowsOf(list(CUSTOMERS, [row]), known)[0]).toMatchObject({
      state: "new",
      twin: { by: "name", suggestion: "new" },
    });
    const chosen = list(CUSTOMERS, [row]);
    chosen.rows = [{ ...chosen.rows[0], choice: "add" }];
    expect(rowsOf(chosen, known)[0].state).toBe("added");
    chosen.rows = [{ ...chosen.rows[0], choice: "off" }];
    expect(rowsOf(chosen, known)[0]).toMatchObject({
      state: "skipped",
      parts: [],
    });
  });

  it("sagt bei einer falschen Adresse, in welcher Spalte sie steht", () => {
    const [row] = rowsOf(
      list(CUSTOMERS, [["Anna", "Muster", "anna(at)example", ""]])
    );
    expect(row.state).toBe("new");
    expect(row.problems).toEqual([
      { column: 2, text: "„anna(at)example“ ist keine E-Mail-Adresse." },
    ]);
  });
});

describe("Projekte", () => {
  const COLUMNS = ["Kunde", "E-Mail", "Projekt", "Gewerk", "Projektstatus"];

  it("legt Kunde und Projekt aus einer Zeile an", () => {
    const rows = rowsOf(
      list(COLUMNS, [
        [
          "Anna Muster",
          "anna@example.com",
          "PV Dach",
          "photovoltaik",
          "MONTAGE",
        ],
        ["Anna Muster", "anna@example.com", "Wallbox", "Zauberei", ""],
      ])
    );
    expect(rows[0].parts).toMatchObject([
      { target: "contact", does: "create" },
      {
        target: "project",
        does: "create",
        data: {
          title: "PV Dach",
          serviceKey: "pv",
          step: "Montage",
          contactId: "contact-t1-2",
        },
      },
    ]);
    expect(rows[1].parts).toMatchObject([
      { target: "contact", does: "use", id: "contact-t1-2" },
      {
        target: "project",
        does: "create",
        data: { contactId: "contact-t1-2", serviceKey: null },
      },
    ]);
    expect(rows[1].problems[0]).toMatchObject({ column: 3 });
  });

  it("lässt ein Projekt, das es schon gibt", () => {
    const [row] = rowsOf(
      list(COLUMNS, [["Anna Muster", "anna@example.com", "PV  dach", "", ""]]),
      {
        contacts: [
          {
            _id: "c1",
            contact: person("Anna", "Muster", { emails: ["anna@example.com"] }),
          },
        ],
        projects: [{ _id: "p1", title: "PV Dach", contactId: "c1" }],
      }
    );
    expect(row.state).toBe("same");
  });

  describe("ohne Namen in der Liste", () => {
    const JOBS = ["Kunde", "E-Mail", "Gewerk", "Anfrage vom"];
    const SERVICES = [
      { key: "pv", name: "Photovoltaik" },
      { key: "wallbox", name: "Wallbox" },
    ];
    const anna = (service: string, day = "") => [
      "Anna Muster",
      "anna@example.com",
      service,
      day,
    ];
    const made = (rows: string[][], known: Partial<Known> = {}) =>
      rowsOf(list(JOBS, rows), { services: SERVICES, ...known });
    const projectsIn = (rows: ReturnType<typeof rowsOf>) =>
      rows.map(({ parts }) => {
        const part = parts.find(({ target }) => target === "project");
        return part && [part.does, part.id];
      });
    const CONTACTS = [
      {
        _id: "c1",
        contact: person("Anna", "Muster", { emails: ["anna@example.com"] }),
      },
    ];

    it("sind eine andere Leistung und ein anderer Tag ein zweites Projekt", () => {
      const rows = made([
        anna("Photovoltaik"),
        anna("Wallbox"),
        anna("Zauberei"),
        anna("Wallbox"),
      ]);
      expect(projectsIn(rows)).toEqual([
        ["create", "project-t1-2"],
        ["create", "project-t1-3"],
        ["create", "project-t1-4"],
        // The same once more is no other job.
        ["use", "project-t1-3"],
      ]);
      expect(rows[0].parts.at(-1)).toMatchObject({
        data: { title: "Anna Muster" },
      });
      expect(rows[1].parts.at(-1)).toMatchObject({
        data: { title: "Anna Muster, Wallbox" },
      });
      expect(
        projectsIn(
          made([anna("Wallbox", "03.11.2026"), anna("Wallbox", "03.12.2026")])
        ).map((entry) => entry?.[0])
      ).toEqual(["create", "create"]);
    });

    it("findet beim zweiten Mal jedes wieder", () => {
      const rows = made(
        [anna("Zauberei", "03.11.2026"), anna("Wallbox", "03.12.2026")],
        {
          contacts: CONTACTS,
          projects: [
            {
              _id: "p1",
              title: "Anna Muster",
              contactId: "c1",
              services: [],
              day: "2026-11-03",
            },
            {
              _id: "p2",
              title: "Anna Muster, Wallbox",
              contactId: "c1",
              services: ["wallbox"],
              day: "2026-12-03",
            },
          ],
        }
      );
      expect(projectsIn(rows)).toEqual([
        ["use", "p1"],
        ["use", "p2"],
      ]);
    });

    it("nennt auch ein Projekt ohne Titel beim Namen", () => {
      const [row] = made([anna("")], {
        contacts: CONTACTS,
        projects: [
          {
            _id: "p1",
            title: "",
            label: "Anfrage vom 01.12.2026",
            contactId: "c1",
          },
          { _id: "p2", title: "Dach", contactId: "c1" },
        ],
      });
      expect(row.projects).toEqual([
        { key: "p1", name: "Anfrage vom 01.12.2026" },
        { key: "p2", name: "Dach" },
      ]);
    });

    it("lässt wählen, wenn es nicht zu erkennen ist", () => {
      const known: Partial<Known> = {
        contacts: CONTACTS,
        projects: [
          { _id: "p1", title: "Dach", contactId: "c1", services: ["pv"] },
          {
            _id: "p2",
            title: "Garage",
            contactId: "c1",
            services: ["wallbox"],
          },
        ],
      };
      const table = list(JOBS, [anna("")]);
      const look = () => rowsOf(table, { services: SERVICES, ...known })[0];
      expect(look()).toMatchObject({
        state: "error",
        projects: [
          { key: "p1", name: "Dach · Photovoltaik" },
          { key: "p2", name: "Garage · Wallbox" },
        ],
      });
      const choose = (project: string) => {
        table.rows = table.rows.map((row) => ({ ...row, project }));
        return projectsIn([look()])[0];
      };
      expect(choose("p2")).toEqual(["use", "p2"]);
      expect(choose("new")).toEqual(["create", "project-t1-2"]);
      // Of another customer: as if nothing was chosen.
      expect(choose("p9")).toBeUndefined();
    });
  });

  it("fragt nach unbekannten Wörtern, das häufigste zuerst, und merkt sich die Antwort", () => {
    const table = list(COLUMNS, [
      ["A", "", "P1", "PV", "offen"],
      ["B", "", "P2", "PV", "offen"],
      ["C", "", "P3", "Klima", "Angebot"],
    ]);
    const questions = openQuestionsOf({ tables: [table], known: NOTHING });
    expect(questions.map(({ word, rows }) => [word, rows])).toEqual([
      ["PV", 2],
      ["offen", 2],
      ["Klima", 1],
    ]);
    table.table.words = {
      "project.service": { pv: "pv", klima: "" },
      "project.step": { offen: "Angebot" },
    };
    expect(openQuestionsOf({ tables: [table], known: NOTHING })).toEqual([]);
    const rows = rowsOf(table);
    expect(rows[0].parts.at(-1)).toMatchObject({
      data: { serviceKey: "pv", step: "Angebot" },
    });
    expect(rows[2].problems).toEqual([]);
  });
});

describe("Termine und Aufgaben", () => {
  const known = {
    contacts: [{ _id: "c1", contact: person("Anna", "Muster") }],
    projects: [{ _id: "p1", title: "PV Dach", contactId: "c1" }],
  };
  it("nimmt nur Arbeitstage und merkt, wer schon verplant ist", () => {
    const rows = rowsOf(
      list(
        ["Kunde", "Montagebeginn", "Ende", "Team"],
        [
          ["Anna Muster", "05.03.2027", "08.03.2027", "team nord"],
          ["Anna Muster", "10.03.2027", "", "Team Süd"],
        ]
      ),
      { ...known, busyDays: ["team2:2027-03-10"] }
    );
    expect(rows[0].parts.at(-1)).toMatchObject({
      target: "booking",
      data: {
        projectId: "p1",
        teamId: "team1",
        days: ["2027-03-05", "2027-03-08"],
      },
    });
    expect(rows[1]).toMatchObject({ state: "error" });
    expect(rows[1].problems[0].text).toBe(
      "Das Projekt hat schon einen Termin."
    );
  });
  it("braucht ein Projekt und ein Team", () => {
    const rows = rowsOf(
      list(["Kunde", "Montagebeginn", "Team"], [["Max Fremd", "bald", ""]]),
      known
    );
    expect(rows[0].problems.map(({ text }) => text)).toEqual([
      "Dazu gibt es kein Projekt.",
      "„bald“ ist kein Datum.",
      "Das Montageteam fehlt.",
    ]);
  });
  it("legt Aufgaben an, auch ohne Projekt", () => {
    const rows = rowsOf(
      list(
        ["Aufgabe", "Zuständig", "Erledigen bis", "Kunde", "Erledigt"],
        [
          [
            "Netzanmeldung",
            "eva@example.com",
            "1. März 2027",
            "Anna Muster",
            "nein",
          ],
          ["Lager räumen", "", "", "", "x"],
        ]
      ),
      known
    );
    expect(rows.map(({ parts }) => parts.at(-1))).toMatchObject([
      {
        data: {
          projectId: "p1",
          personId: "user1",
          due: "2027-03-01",
          isDone: false,
        },
      },
      { data: { projectId: null, personId: null, due: null, isDone: true } },
    ]);
  });
});

describe("Offene Rechnungen", () => {
  const COLUMNS = [
    "Rechnungsnummer",
    "Rechnungsdatum",
    "Kunde",
    "Rechnungsbetrag",
    "Offener Betrag",
  ];
  it("rechnet, was schon bezahlt ist, und nimmt keine Nummer zweimal", () => {
    const rows = rowsOf(
      list(COLUMNS, [
        ["ALT-17", "15.12.2026", "Anna Muster", "1.200,00", "200,00"],
        ["alt 17", "15.12.2026", "Anna Muster", "50", "50"],
        ["ALT-18", "15.12.2026", "Anna Muster", "50", "60"],
        ["RE-1", "15.12.2026", "Anna Muster", "50", ""],
      ]),
      { invoiceNumbers: ["RE-1"] }
    );
    expect(rows.map(({ state }) => state)).toEqual([
      "new",
      "error",
      "error",
      "error",
    ]);
    expect(rows[0].parts.map(({ target }) => target)).toEqual([
      "contact",
      "project",
      "invoice",
    ]);
    expect(rows[0].parts[2]).toMatchObject({
      data: {
        number: "ALT-17",
        cents: 120000,
        paidCents: 100000,
        day: "2026-12-15",
      },
    });
  });
  it("zählt nicht auf etwas aus einer Zeile mit Fehler", () => {
    const rows = rowsOf(
      list(COLUMNS, [
        ["A-1", "kein Tag", "Anna Muster", "50", ""],
        ["A-1", "15.12.2026", "Anna Muster", "50", ""],
      ])
    );
    expect(rows[1].parts.map(({ does }) => does)).toEqual([
      "create",
      "create",
      "create",
    ]);
  });
});

describe("Artikel", () => {
  it("nimmt die Regeln von „Partner & Preise“, je Händler", () => {
    const rows = rowsOf(
      list(
        ["Art.-Nr.", "Bezeichnung", "EK-Preis", "Lieferant"],
        [
          ["K1", "Klemme", "1,50", "Muster Handel"],
          ["K2", "Kabel", "1.234,56", "Unbekannt"],
          ["K3", "Dose", "auf Anfrage", ""],
          ["K1", "Klemme", "2,00", ""],
        ],
        { name: "Preisliste.xlsx" }
      ),
      {
        dealers: [{ key: "d1", name: "Muster Handel" }],
        articles: [
          {
            _id: "a1",
            partnerId: "d1",
            number: "K1",
            name: "Klemme",
            unit: "piece",
            cents: 140,
          },
        ],
      }
    );
    expect(rows.map(({ state }) => state)).toEqual([
      "added",
      "error",
      "error",
      "new",
    ]);
    expect(rows[0].parts[0]).toMatchObject({
      does: "change",
      id: "a1",
      data: { cents: 150 },
    });
  });
});

describe("Vorschau", () => {
  it("zählt, filtert und sagt, was noch fehlt", () => {
    const table = list(CUSTOMERS, [
      ["Anna", "Muster", "", ""],
      ["", "", "x", ""],
    ]);
    const input = {
      tables: [table],
      known: NOTHING,
      makeId: (_: string, row: number, target: ImportTarget) =>
        `${target}${row}`,
    };
    const preview = previewOf(input, { state: "new", offset: 0, limit: 50 });
    expect(preview).toMatchObject({
      counts: { new: 1, skipped: 1 },
      targets: { contact: { created: 1, changed: 0 } },
      total: 1,
      obstacles: [],
    });
    expect(preview.rows[0]).toMatchObject({
      row: 2,
      parts: [{ target: "contact", does: "create" }],
    });
    table.table.mapping = [null, null, null, null];
    expect(obstaclesOf([table.table])[0]).toContain("fehlt die Spalte");
    table.table.targets = [];
    expect(obstaclesOf([table.table])[0]).toContain("Bitte wählen");
    expect(obstaclesOf([{ ...table.table, isOn: false }])).toHaveLength(1);
  });

  it("schafft 20.000 Zeilen in kurzer Zeit", () => {
    const rows = Array.from({ length: 20_000 }, (_, at) => [
      "Kunde",
      `Nummer ${at % 15_000}`,
      `k${at % 15_000}@example.com`,
      "",
    ]);
    const started = Date.now();
    const planned = plan(list(CUSTOMERS, rows));
    expect(countRows(planned)).toMatchObject({ new: 15_000, same: 5_000 });
    expect(Date.now() - started).toBeLessThan(8_000);
  });
});
