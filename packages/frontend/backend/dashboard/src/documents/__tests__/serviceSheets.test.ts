import { describe, expect, it, vi } from "vitest";
import { EMPTY_SCOPE } from "../../templates/scope";
import { acceptanceContent, parseAcceptance } from "../acceptance";
import { draftedFields, draftPaper } from "../draftPaper";
import {
  PAPER_KIND_KEYS,
  paperDefinition,
  paperFields,
  photoSections,
} from "../paperKinds";
import { paperBody } from "../paperPage";
import { parsePaperPhotos, parsePaperValues } from "../papers";
import { paperServices, prefillPaper, type ProjectFacts } from "../prefill";
import {
  acceptanceChecks,
  type PaperService,
  type ServiceFacts,
  sheetField,
} from "../serviceSheets";

const PV: PaperService = { key: "pv", name: "Photovoltaik", origin: "pv" };
const KLIMA: PaperService = {
  key: "klima",
  name: "Klimaanlage",
  origin: "klima",
};
const OWN: PaperService = { key: "brunnen", name: "Brunnen", origin: "" };
const SUBMIT = "a".repeat(24);

const facts = (...works: PaperService[]): ProjectFacts => ({
  title: "Haus Beispiel",
  customerName: "Maria Muster",
  phone: "",
  address: "Musterstraße 1",
  company: { name: "Beispiel GmbH", phone: "" },
  appointment: null,
  teams: [],
  kwp: 0,
  roofs: [],
  scope: { ...EMPTY_SCOPE, components: ["paneele"] },
  material: [
    {
      _id: "1",
      articleId: null,
      name: "Leitung",
      quantity: 8,
      unit: "metre",
      service: "klima",
      source: "von Hand",
      assumed: false,
      asOf: "2027-03-01",
      state: "inStore",
      installed: null,
      dealer: "",
      note: "",
    },
  ],
  tasks: [],
  services: [],
  times: [],
  works: works.map(
    (work): ServiceFacts => ({
      ...work,
      size: work.key === "klima" ? "Innengeräte: 3 Stück" : "",
      proof: ["Foto: Außengerät"],
    })
  ),
});

describe("papers for Photovoltaik", () => {
  it("are the same with the service as without one", () => {
    for (const kind of PAPER_KIND_KEYS) {
      expect(paperDefinition(kind, [PV])).toBe(paperDefinition(kind));
      expect(prefillPaper(kind, facts(PV))).toEqual(
        prefillPaper(kind, { ...facts(), works: undefined })
      );
    }
    expect(paperServices(facts(PV))).toBeUndefined();
    expect(acceptanceChecks([PV])).toEqual([]);
  });
});

describe("papers for other services", () => {
  const titles = (
    kind: (typeof PAPER_KIND_KEYS)[number],
    ...services: PaperService[]
  ) => paperDefinition(kind, services).sections.map(({ title }) => title);

  it("have a section for each and say nothing of a roof without a plant", () => {
    expect(titles("assemblyOverview", KLIMA)).toEqual([
      "Projekt",
      "Klimaanlage",
      "Leitungsweg",
      "Zähler und Sicherungskasten",
      "Material und Abholort",
      "Was dem Kunden wichtig ist",
      "Besonderheiten",
    ]);
    expect(titles("siteInfo", PV, KLIMA, OWN)).toEqual([
      "Projekt",
      "Anlage",
      "Klimaanlage",
      "Brunnen",
      "Kabelweg",
      "Schnittstelle",
      "Wer bringt welches Material?",
      "Besonderheiten",
    ]);
  });

  it("have keys the database can keep, each once", () => {
    for (const kind of PAPER_KIND_KEYS) {
      const keys = paperFields(kind, [PV, KLIMA, OWN]).map(({ key }) => key);
      expect(new Set(keys).size).toBe(keys.length);
      expect(keys.filter((key) => /[.$]/.test(key))).toEqual([]);
    }
  });

  it("begin with size, checklist and what the company asks for", () => {
    const values = prefillPaper("workInstruction", facts(KLIMA));
    expect(values.work).toBe("Klimaanlage (Innengeräte: 3 Stück)");
    expect(values[sheetField("klima", "checks")]).toContain(
      "Leitungen auf Dichtheit geprüft"
    );
    expect(values[sheetField("klima", "proof")]).toBe("Foto: Außengerät");
    expect(
      prefillPaper("siteInfo", facts(KLIMA))[sheetField("klima", "size")]
    ).toBe("Innengeräte: 3 Stück");
    expect(prefillPaper("workInstruction", facts(PV, KLIMA))).toMatchObject({
      work: "Montage: Paneele.\nKlimaanlage (Innengeräte: 3 Stück)",
      material: "8 m Leitung (Klimaanlage): Lager",
    });
  });

  it("do not say beforehand what was checked, and claim no Prüfprotokoll", () => {
    expect(
      prefillPaper("workReport", facts(KLIMA))[sheetField("klima", "checks")]
    ).toBe("");
    const { closing } = paperDefinition("workReport", [KLIMA]);
    expect(closing).toMatch(/Prüfprotokolle und Befunde ersetzt .* nicht/);
    expect(
      JSON.stringify(
        PAPER_KIND_KEYS.map((kind) => paperDefinition(kind, [KLIMA, OWN]))
      )
    ).not.toMatch(/ÖNORM|OVE|EN \d|normgerecht/);
  });

  it("keep what is typed into them, and only for their services", () => {
    const key = sheetField("klima", "outdoor");
    const sent = { [key]: "Garten", [sheetField("gibt-es-nicht", "x")]: "?" };
    expect(parsePaperValues("siteInfo", sent, [KLIMA])).toMatchObject({
      [key]: "Garten",
    });
    expect(
      Object.keys(parsePaperValues("siteInfo", sent, [KLIMA]))
    ).not.toContain(sheetField("gibt-es-nicht", "x"));
    expect(parsePaperValues("siteInfo", sent)).not.toHaveProperty(key);

    const section = photoSections("siteInfo", [KLIMA]).at(0)!.key;
    const file = {
      name: "foto.jpg",
      filePath: "a/foto.jpg",
      size: 10,
      type: "image/jpeg",
    };
    const photos = [{ filePath: file.filePath, section, caption: "" }];
    const read = (services?: PaperService[]) => {
      const result = parsePaperPhotos("siteInfo", photos, [file], services);
      return "value" in result ? result.value.length : null;
    };
    expect([read([KLIMA]), read()]).toEqual([1, 0]);
  });

  it("are printed with their services", () => {
    const values = { [sheetField("klima", "outdoor")]: "Garten" };
    const html = (services?: PaperService[]) =>
      String(paperBody({ kind: "siteInfo", values, services }, []));
    expect(html([KLIMA])).toContain("Klimaanlage");
    expect(html([KLIMA])).toContain("Garten");
    expect(html()).not.toContain("Garten");
  });

  it("tell Claude what the project is about", async () => {
    const sentFor = async (...works: PaperService[]): Promise<string> => {
      const create = vi.fn().mockResolvedValue({
        stop_reason: "end_turn",
        content: [{ type: "text", text: JSON.stringify({ questions: [] }) }],
      });
      await draftPaper(
        {
          kind: "workInstruction",
          fields: draftedFields("workInstruction"),
          values: {},
          project: { facts: facts(...works), answers: "" },
        },
        {
          client: { beta: { messages: { create } } } as any,
          meter: { mayCall: async () => true, record: async () => undefined },
        }
      );
      return JSON.stringify(create.mock.calls[0][0].messages);
    };
    const about = "Leistungen dieses Projekts";
    expect(await sentFor(KLIMA)).toContain(
      `${about}: Klimaanlage. Es geht nicht um Photovoltaik`
    );
    expect(await sentFor(PV, KLIMA)).toContain(
      `${about}: Photovoltaik, Klimaanlage.\\nFelder`
    );
    expect(await sentFor(PV)).not.toContain(about);
  });
});

describe("the Abnahmeprotokoll", () => {
  const input = {
    day: "2027-01-01",
    place: "",
    people: "",
    scope: "Klimaanlage",
    result: "accepted",
    remarks: "",
    defects: [],
  };

  it("says for each service what was looked at together", () => {
    const [first, ...rest] = acceptanceChecks([KLIMA, OWN]);
    const parsed = parseAcceptance(
      { ...input, checks: [{ ...first, done: true }, ...rest] },
      SUBMIT
    );
    if ("errors" in parsed) throw new Error(JSON.stringify(parsed.errors));
    const { parts } = acceptanceContent(
      parsed.value,
      { project: "Haus", customer: "Muster" },
      "Gelesen."
    );
    expect(parts.map(({ title }) => title)).toEqual([
      "Was übernommen wird",
      "Klimaanlage: gemeinsam angesehen",
      "Brunnen: gemeinsam angesehen",
      "Ergebnis",
    ]);
    expect(parts[1].text.split("\n").slice(0, 2)).toEqual([
      "Ja: Geräte hängen an den vereinbarten Plätzen",
      "Nein: Kühlen und Heizen an jedem Innengerät gezeigt",
    ]);
  });

  it("stays as it is without checks, whatever is sent", () => {
    for (const checks of [undefined, [], "x", [{ id: "$where", text: "x" }]]) {
      const parsed = parseAcceptance({ ...input, checks }, SUBMIT);
      expect("value" in parsed && parsed.value).not.toHaveProperty("checks");
    }
  });
});
