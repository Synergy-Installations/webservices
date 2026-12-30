import { describe, expect, it, vi } from "vitest";
import { newDraft, releaseDraft } from "../../platform/release";
import { EMPTY_SCOPE } from "../../templates/scope";
import { answersText } from "../answersText";
import { contactFree } from "../contactFree";
import {
  cleanPaperDraft,
  draftedFields,
  draftMaterial,
  draftPaper as askForDraft,
} from "../draftPaper";
import { CONTACT_FIELDS, PAPER_KIND_KEYS, paperFields } from "../paperKinds";
import { handoverBody, paperBody, pdfFilename } from "../paperPage";
import {
  mayReadPaper,
  Paper,
  paperOverview,
  parsePaperPhotos,
  parsePaperValues,
  releasedPaper,
} from "../papers";
import { photoType, readPhotos } from "../photoData";
import { prefillPaper, ProjectFacts } from "../prefill";

const PERSON = { kind: "person", userId: "p" } as const;
const AT = new Date("2027-03-10T10:00:00Z");

const paper = (over: Partial<Paper> = {}, version = 1): Paper => ({
  _id: `v${version}`,
  kind: "workInstruction",
  values: {},
  photos: [],
  questions: [],
  revision: 1,
  release: { ...newDraft(PERSON), version },
  ...over,
});
const released = (version: number): Paper => {
  const result = releaseDraft(paper({}, version).release, PERSON, false, AT);
  if ("error" in result) throw new Error(result.error);
  return paper({ release: result.release }, version);
};

const FACTS: ProjectFacts = {
  title: "PV-Anlage Musterhof",
  customerName: "Maria Muster",
  phone: "0660 1234567",
  address: "Musterstraße 1\n1000 Musterstadt",
  company: { name: "Beispiel GmbH", phone: "+43 1 2345678" },
  appointment: { from: "2027-03-08", to: "2027-03-09" },
  teams: [{ name: "Team Nord", labels: ["Paneele", "Kabelweg"] }],
  kwp: 8.8,
  roofs: [
    {
      text: "Steildach (Ziegel), 20 Module × 440 Wp, Süden, 30° Neigung",
      tilt: 30,
      covering: "Ziegel",
      modules: { count: 20, wp: 440 },
    },
  ],
  scope: {
    ...EMPTY_SCOPE,
    handover: "wechselrichter",
    components: ["paneele", "wechselrichter"],
  },
  material: [
    {
      _id: "1",
      articleId: null,
      name: "Schiene",
      quantity: 12,
      unit: "piece",
      source: "von Hand",
      assumed: false,
      asOf: "2027-03-01",
      state: "inStore",
      installed: null,
      dealer: "",
      note: "",
    },
  ],
  tasks: [
    { title: "Schienen montieren", done: true },
    { title: "Potenzialausgleich", done: false },
  ],
  services: [
    {
      _id: "1",
      day: "2027-03-08",
      what: "Kabelkanal versetzt",
      persons: 2,
      hours: 1.5,
      material: "",
      km: 0,
      performedBy: "",
      photos: [],
      createdBy: "m",
      state: "checked",
      reason: "",
      price: {
        cents: 12_300,
        source: "von Hand",
        assumed: false,
        asOf: "2027-03-08",
      },
      sharedAt: null,
      confirmed: null,
    },
  ],
  times: [
    {
      day: "2027-03-08",
      persons: 2,
      names: "Anna, Ben",
      from: "07:00",
      to: "15:30",
      breakMinutes: 30,
      km: 20,
      note: "Maria Muster möchte die Leitung im Keller",
    },
  ],
};

describe("prefill", () => {
  it("fills in what the project knows and nothing else", () => {
    const values = prefillPaper("workInstruction", FACTS);
    expect(values).toMatchObject({
      project: "PV-Anlage Musterhof",
      appointment: "08.03.2027 bis 09.03.2027",
      teams: "Team Nord: Paneele, Kabelweg",
      contactSite: "Maria Muster, 0660 1234567",
      material: "12 Stück Schiene: Lager",
      special: "",
      manuals: "",
      rest: "",
    });
    expect(values.work).toContain("Wechselrichter");
    expect(Object.keys(values)).toEqual(
      paperFields("workInstruction").map(({ key }) => key)
    );
  });

  it("says which numbers are only from the customer", () => {
    const values = prefillPaper("assemblyOverview", FACTS);
    expect(values.power).toBe("8,8 kWp (laut Anfrage, bitte prüfen)");
    expect(values.modules).toContain("20 × 440 Wp");
    expect(values.roofTilt).toContain("30°");
    expect(values.eavesHeight).toBe("");
  });

  it("documents the work without prices", () => {
    const values = prefillPaper("workReport", FACTS);
    expect(values.done).toBe("Schienen montieren");
    expect(values.remarks).toBe("Noch offen: Potenzialausgleich");
    expect(values.extra).toBe("08.03.2027: Kabelkanal versetzt · 3 Stunden");
    expect(values.hours).toBe("08.03.2027: 16 Stunden (Anna, Ben)");
    expect(JSON.stringify(values)).not.toMatch(/123|€/);
  });

  it("stays empty for an empty project", () => {
    const empty: ProjectFacts = {
      ...FACTS,
      title: "",
      customerName: "",
      phone: "",
      address: "",
      company: { name: "", phone: "" },
      appointment: null,
      teams: [],
      kwp: 0,
      roofs: [],
      scope: EMPTY_SCOPE,
      material: [],
      tasks: [],
      services: [],
      times: [],
    };
    for (const kind of PAPER_KIND_KEYS) {
      expect(Object.values(prefillPaper(kind, empty)).filter(Boolean)).toEqual(
        []
      );
    }
  });
});

describe("who sees a paper", () => {
  const papers = [paper({}, 3), released(2), released(1)];

  it("Monteure only get the newest released version", () => {
    expect(releasedPaper(papers, "workInstruction")?._id).toBe("v2");
    expect(mayReadPaper("crew", papers[0], papers)).toBe(false);
    expect(mayReadPaper("crew", papers[1], papers)).toBe(true);
    expect(mayReadPaper("crew", papers[2], papers)).toBe(false);
    expect(mayReadPaper("office", papers[0], papers)).toBe(true);
    expect(mayReadPaper("customer", papers[1], papers)).toBe(false);
    expect(mayReadPaper("guest", papers[1], papers)).toBe(false);
  });

  it("does not tell Monteure about drafts", () => {
    expect(paperOverview("crew", papers)[0]).toMatchObject({
      draft: null,
      released: { version: 2 },
    });
    expect(paperOverview("office", papers)[0]).toMatchObject({
      draft: { version: 3 },
    });
  });
});

describe("input", () => {
  it("only takes the fields of the kind", () => {
    const values = parsePaperValues("siteInfo", {
      power: "8,8 kWp\nmehr",
      eavesHeight: "5 m",
      release: "released",
    });
    expect(values.power).toBe("8,8 kWp, mehr");
    expect(values).not.toHaveProperty("eavesHeight");
    expect(values).not.toHaveProperty("release");
  });

  it("only takes photos the user may read", () => {
    const known = [
      { name: "Dach.jpg", filePath: "/a/dach.jpg", size: 10 },
      { name: "Plan.pdf", filePath: "/a/plan.pdf", size: 10 },
      { name: "Handy.heic", filePath: "/a/handy.heic", size: 10 },
    ];
    const choose = (...paths: string[]) =>
      parsePaperPhotos(
        "workInstruction",
        paths.map((filePath) => ({ filePath, section: "survey" })),
        known
      );
    expect(
      choose("/a/dach.jpg", "/a/dach.jpg", "/a/plan.pdf", "/a/handy.heic")
    ).toEqual({ value: [{ file: known[0], caption: "", section: "survey" }] });
    expect(choose("/fremd/foto.jpg")).toEqual({ value: [] });
    expect(
      parsePaperPhotos(
        "workInstruction",
        [{ filePath: "/a/dach.jpg", section: "gibtsnicht" }],
        known
      )
    ).toEqual({ value: [] });
    expect(
      parsePaperPhotos(
        "workReport",
        [{ filePath: "/a/dach.jpg", section: "photos" }],
        [{ ...known[0], size: 40 * 1024 * 1024 }]
      )
    ).toHaveProperty("error");
  });
});

describe("contact data", () => {
  it("is taken out of free text", () => {
    const text = contactFree(
      "Frau Muster (maria@example.com, +43 660 1234567 oder 0660/1234567) in der Musterstraße 1, 1000 Musterstadt. Leitung 12 m, Termin 2027-03-08. Musterung bleibt.",
      FACTS
    );
    expect(text).not.toMatch(/Muster[^u]|maria|1234567|Musterstraße/);
    expect(text).toContain("Leitung 12 m, Termin 2027-03-08");
    expect(text).toContain("Musterung bleibt");
  });

  it("never reaches Claude", async () => {
    const project = {
      facts: FACTS,
      answers: "Nachricht: Hier Maria Muster, bitte unter 0660 1234567 melden",
    };
    const create = vi.fn().mockResolvedValue({
      stop_reason: "end_turn",
      content: [
        {
          type: "text",
          text: JSON.stringify({
            work: "Schienen und Module montieren.",
            special: "Für [Kunde] wichtig: Keller.",
            contactSite: "Erfunden",
            questions: ["Dachtyp prüfen", ""],
          }),
        },
      ],
    });
    const draft = await askForDraft(
      {
        kind: "workInstruction",
        fields: draftedFields("workInstruction"),
        values: prefillPaper("workInstruction", FACTS),
        project,
      },
      {
        client: { beta: { messages: { create } } } as any,
        meter: { mayCall: async () => true, record: async () => undefined },
      }
    );
    const sent = JSON.stringify(create.mock.calls[0][0]);
    expect(sent).not.toMatch(/Maria|Musterstraße|1234567|Musterstadt|Muster /);
    expect(sent).not.toMatch(/12_?300|123,00/);
    expect(sent).toContain("Kabelkanal versetzt");
    expect(draft).toEqual({
      values: {
        work: "Schienen und Module montieren.",
        special: "Für wichtig: Keller.",
      },
      questions: ["Dachtyp prüfen"],
    });
  });

  it("Claude may never write a field with contact data", () => {
    for (const kind of PAPER_KIND_KEYS) {
      const keys = draftedFields(kind).map(({ key }) => key);
      expect(keys.length).toBeGreaterThan(0);
      expect(keys.filter((key) => CONTACT_FIELDS.includes(key))).toEqual([]);
      expect(
        draftMaterial(kind, prefillPaper(kind, FACTS), {
          facts: FACTS,
          answers: "",
        })
      ).not.toMatch(/Maria|0660|Musterstraße/);
    }
    expect(cleanPaperDraft(draftedFields("siteInfo"), "kaputt")).toEqual({
      values: { cable: "", special: "" },
      questions: [],
    });
  });

  it("answers come without the contact form", () => {
    const form = (uid: string, title: string, selected: object) => ({
      uid,
      title,
      selected,
    });
    expect(
      answersText({
        a: {
          title: "Dach",
          form: {
            x: form("dach", "Untergrund", { selectedOptions: ["Ziegel"] }),
            y: form("leer", "Leer", { inputValue: "" }),
          },
        },
        b: {
          form: {
            n: form("submit-form-name", "Name", { inputValue: "Maria Muster" }),
            m: form("submit-form-textarea", "Nachricht", {
              inputValue: "Bitte im Frühling",
            }),
          },
        },
      })
    ).toBe("Untergrund: Ziegel\nNachricht: Bitte im Frühling");
  });
});

describe("PDF", () => {
  it("leaves out empty sections and escapes what was typed", () => {
    const html = paperBody(
      {
        kind: "workInstruction",
        values: {
          ...prefillPaper("workInstruction", FACTS),
          special: "<script>x</script>",
        },
      },
      [
        {
          dataUri: "data:image/png;base64,AAAA",
          caption: "Dach",
          section: "survey",
        },
      ]
    ).toString();
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("Montageanleitungen</h2>");
    expect(html).toContain("Fotos der Besichtigung");
    expect(html).toContain("örtlichen und technischen Vorschriften");
  });

  it("lists the files of the Abschlussmappe", () => {
    const html = handoverBody([
      {
        key: "plans",
        label: "Pläne",
        isMissing: false,
        files: [{ name: "Stringplan.pdf", filePath: "/geheim/x.pdf" }],
      },
      { key: "photos", label: "Fotos", isMissing: true, files: [] },
    ]).toString();
    expect(html).toContain("Stringplan.pdf");
    expect(html).not.toContain("geheim");
    expect(html).not.toContain("Fotos");
    expect(pdfFilename("Montageübersicht", 2)).toBe(
      "montageuebersicht-fassung-2.pdf"
    );
  });

  it("checks what a photo really is", async () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
    expect(photoType(jpeg)).toBe("image/jpeg");
    expect(photoType(Buffer.from("<svg>"))).toBeNull();
    const photo = {
      file: { name: "Dach.jpg", filePath: "/a/dach.jpg" },
      caption: "Dach",
      section: "survey",
    };
    await expect(
      readPhotos([photo], async () => ({ bytes: jpeg }))
    ).resolves.toEqual([
      {
        caption: "Dach",
        section: "survey",
        dataUri: `data:image/jpeg;base64,${jpeg.toString("base64")}`,
      },
    ]);
    await expect(
      readPhotos([photo], async () => ({ bytes: Buffer.from("<svg>") }))
    ).rejects.toThrow("Dach.jpg");
  });
});
