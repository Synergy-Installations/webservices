import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  asksTwice,
  isWeighty,
  type ProposalDraft,
} from "@com.synergy/frontend-backend-dashboard/assistant/proposals";
import { runInLanguage } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import { FEATURE_KEYS } from "@com.synergy/frontend-backend-dashboard/platform/features";
import { STEP_TITLES } from "@com.synergy/frontend-backend-dashboard/templates/stepTemplates";
import { TOOLS } from "../../../app/[locale]/api/dashboard/assistant/_tools";
import {
  askIn,
  type Asker,
  clickIn,
  doneIn,
  OLDER_PROPOSALS,
} from "../testing/areas";
import { type Seeds, seedsOf } from "../testing/areaSeeds";
import { germanOnCard } from "../testing/stillGerman";
import {
  createWorld,
  HOLZ,
  mails,
  oid,
  OTHER_PROJECT,
  PEOPLE,
  type Person,
  PRIVATE_STEP,
  PROJECT,
  STEP,
  type World,
} from "./dailyWorld";
import {
  approval,
  process as flowOf,
  Processes,
  taskFor,
} from "./processWorld";

vi.hoisted(() => {
  process.env.MONGODB_URI = "mongodb://not-used.invalid/test";
  process.env.UPLOAD_TOKEN_SECRET = "only-for-this-test";
});
vi.mock("@clerk/nextjs/server", async () =>
  (await import("./dailyWorld")).clerk()
);
vi.mock(
  "../../../../../../packages/frontend/backend/dashboard/src/helper/api/email/sendDashboardMail",
  async () => (await import("./dailyWorld")).mailer()
);
vi.mock(
  "../../../../../../packages/frontend/backend/dashboard/src/pdf/htmlToPdf",
  () => ({
    PdfError: class extends Error {},
    htmlToPdf: async () => Buffer.from("PDF"),
  })
);
vi.mock(
  "../../../../../../packages/frontend/backend/dashboard/src/pdf/logo",
  () => ({ loadLogo: async () => null })
);
vi.mock(
  "../../../../../../packages/frontend/backend/dashboard/src/storage/storedFiles",
  () => ({
    storeSubmitFile: async ({ filename }: { filename: string }) => ({
      name: filename,
      filePath: `/user-upload/dashboard/x/${filename}`,
      type: "application/pdf",
    }),
    readStoredFile: async () => ({ bytes: Buffer.from("PDF") }),
    fetchStoredFile: async () => new Response("x"),
  })
);
// Real routes, several in one test: slow while other checks run.
vi.setConfig({ testTimeout: 60_000 });

let world: World;
let seeds: Seeds;
let flows: Processes;
beforeAll(async () => {
  world = await createWorld();
  seeds = seedsOf(world);
  flows = new Processes(world);
}, 120_000);

const { releaseSecondPerson: _, ...ON } = Object.fromEntries(
  FEATURE_KEYS.map((key) => [key, true as const])
);
beforeEach(async () => {
  await world.reset();
  await world.setSwitches(ON);
  await world.setSwitches(ON, HOLZ);
});

const HANNA: Asker = ["hanna", HOLZ];
const nameOf = (who: Asker) => [who].flat()[0];

const cardsOf = async (
  who: Asker,
  tool: string,
  input: Record<string, unknown>,
  options = {}
): Promise<ProposalDraft[]> => {
  const { isError, text, drafts } = await askIn(
    world,
    who,
    tool,
    input,
    options
  );
  if (isError) throw new Error(`${tool}: ${text}`);
  return drafts;
};
const cardOf = async (...args: Parameters<typeof cardsOf>) =>
  (await cardsOf(...args))[0];

/**
 * Names, the steps of a Vorlage and what stands in a questionnaire: for
 * customers, not of ours.
 */
const THEIR_WORDS = [
  ...Object.values(STEP_TITLES),
  "SYNERGIE Montagen",
  "Passend zur Anfrage",
  "Ihre Kontaktdaten",
  "Kontakt",
  "Möchten Sie uns noch etwas sagen?",
  "Ich bin einverstanden, dass meine Angaben für die Bearbeitung meiner Anfrage verwendet werden.",
];

/** What is stored, without what every request leaves behind. */
const stored = () =>
  JSON.stringify(
    Object.fromEntries(
      [
        "Submit",
        "Step",
        "Task",
        "Contact",
        "Invoice",
        "Payment",
        "Offer",
        "WorkDocument",
        "GuestAssignment",
        "IncomingInvoice",
        "Qualification",
        "CompanyAvailability",
        "Questionnaire",
        "PvConfigurator",
        "CompanySetup",
        "FeatureSettings",
        "CompanySettings",
        "Settings",
        "StepTemplate",
        "StepTemplateSettings",
        "User",
        "CompanyMember",
        "Invitation",
        "AccessRequest",
        "Team",
        "Vault",
        "Acceptance",
        "CheckNote",
        "HelpRequest",
        "Subscription",
        "BillOfMaterials",
        "WorkTime",
        "ExtraService",
        "Message",
        "Asset",
        "SettingsVersion",
        "AssistantPastChat",
        "ProjectRequest",
        "ProcessRun",
        "ProcessStep",
        "ImportRun",
        "ImportPiece",
        "ImportEntry",
      ].map((model) => [model, world.list(model)])
    ),
    // Whoever looks at the subscription brings it up to date.
    (key, value) =>
      key === "syncedAt" || key === "updatedAt" ? undefined : value
  );

interface Case {
  tool: string;
  /** If a tool stands here several times. */
  name?: string;
  input: Record<string, unknown> | (() => unknown);
  /** Whose card it is; Olga is an administrator. */
  who?: Asker;
  /** Refused, before there is a card and again by the route. */
  refused?: Person[];
  /** How often the person clicks; 0: a plain card. */
  clicks: 0 | 1 | 2;
  /**
   * There is no id in it, so an administrator of another company gets a card
   * too, and it changes only their own company.
   */
  isOwn?: true;
  values?: Record<string, string>;
  /** What is stored after the click. */
  after?: () => void;
  options?: { text?: string; submitId?: string };
}

const OUTSIDE: Person[] = ["karl", "fremd", "mario"];
const NO_ADMINS: Person[] = ["otto", "petra", "preis", ...OUTSIDE];

const done = (
  who: Asker,
  tool: string,
  input: Record<string, unknown>
): Promise<any> => doneIn(world, who, tool, input);
const newForm = async (): Promise<string> =>
  (
    await done("olga", "fragebogen_entwerfen", {
      name: "Wärmepumpe",
      vorlage: "heatPump",
    })
  ).id;
const newTemplate = async (): Promise<{
  key: string;
  steps: { key: string }[];
}> => {
  const { templates } = await done("olga", "vorlage_aendern", {
    vorlage: "standard",
    aktion: "kopieren",
  });
  return templates.find(({ name }: { name: string }) =>
    name.startsWith("Kopie von")
  );
};
const contactIds = async (): Promise<string[]> => {
  await askIn(world, "olga", "kontakte_lesen", { was: "liste" });
  return world.list("Contact").map(({ _id }) => String(_id));
};
const last = (model: string): any => world.list(model).at(-1);
/** One „Ablauf“ that runs in the project of Olga and waits for the office. */
const waitingRun = async (more: object = {}): Promise<string> => {
  await flows.set([flowOf([approval("frage"), taskFor("danach")], more)]);
  await done("olga", "ablauf_steuern", {
    anfrage: PROJECT,
    aktion: "starten",
    ablauf: "ablauf",
  });
  return String(last("ProcessRun")._id);
};
const byHand = { trigger: { kind: "manual" } };
const ownProcesses = (): any[] =>
  (world.get("CompanySetup", "setup-processes") as any)?.value.processes ?? [];
const WALLBOX = {
  name: "Wallbox: Foto anfordern",
  trigger: { kind: "event", event: "submitCreated" },
  conditions: [],
  blocks: [
    { kind: "action", action: { kind: "requestMissing", to: "customer" } },
    {
      kind: "wait",
      until: { kind: "requests" },
      late: { days: 3, blocks: [taskFor("anrufen", "Kunden anrufen")] },
    },
  ],
};

const CASES: Case[] = [
  {
    tool: "kontakt_speichern",
    input: { vorname: "Eva", nachname: "Neu", schlagwoerter: ["Lager"] },
    clicks: 0,
    isOwn: true,
    refused: ["petra", ...OUTSIDE],
    after: () => expect(last("Contact").name).toContain("Neu"),
  },
  {
    tool: "import_anpassen",
    input: () => ({
      import: seeds.importRun(),
      tabelle: "f0r0",
      spalten: [{ nr: 4, feld: "contact.note" }],
      doppelte: "add",
      markierung: "Messe",
    }),
    clicks: 0,
    refused: NO_ADMINS,
    after: () => {
      const [table] = last("ImportRun").tables;
      expect(table.mapping[3]).toBe("contact.note");
      expect(table.mapping[0]).toBe("contact.firstName");
      expect(table.options).toMatchObject({ duplicates: "add", tag: "Messe" });
    },
  },
  {
    tool: "import_ausfuehren",
    name: "uebernehmen",
    input: () => ({ import: seeds.importRun(), aktion: "uebernehmen" }),
    clicks: 1,
    refused: NO_ADMINS,
    // The rest goes on in the background: importRoutes.test.ts.
    after: () => expect(last("ImportRun").state).toBe("applying"),
  },
  {
    tool: "import_ausfuehren",
    name: "weitermachen",
    input: () => ({
      import: seeds.importRun({ state: "stopped", isPlanned: true }),
      aktion: "weitermachen",
    }),
    clicks: 1,
    refused: NO_ADMINS,
    after: () => expect(last("ImportRun").state).toBe("applying"),
  },
  {
    tool: "import_ausfuehren",
    name: "von_claude_lesen",
    input: () => ({
      import: seeds.importRun(),
      aktion: "von_claude_lesen",
      lesen: [{ datei: "f1r0", ziele: ["contact"] }],
    }),
    clicks: 1,
    refused: NO_ADMINS,
    after: () =>
      expect(last("ImportRun").readings[0]).toMatchObject({
        state: "asked",
        targets: ["contact"],
      }),
  },
  {
    tool: "import_ausfuehren",
    name: "zuruecknehmen",
    input: () => ({
      import: seeds.importRun({ state: "done", appliedAt: new Date() }),
      aktion: "zuruecknehmen",
    }),
    clicks: 2,
    refused: NO_ADMINS,
    after: () => expect(last("ImportRun").state).toBe("undoing"),
  },
  {
    tool: "import_ausfuehren",
    name: "verwerfen",
    input: () => ({ import: seeds.importRun(), aktion: "verwerfen" }),
    clicks: 2,
    refused: NO_ADMINS,
    after: () => expect(world.list("ImportRun")).toEqual([]),
  },
  {
    tool: "freie_aufgabe",
    input: { titel: "Leiter prüfen", zustaendig: PEOPLE.otto._id },
    clicks: 0,
    refused: ["preis", "karl", "fremd"],
    after: () => expect(last("Task").title).toBe("Leiter prüfen"),
  },
  {
    tool: "rechnung_ausfuehren",
    name: "freigeben",
    input: () => {
      seeds.company();
      world.put("ProjectClosing", {
        submitId: oid(PROJECT),
        closedAt: new Date(),
        closedBy: PEOPLE.olga._id,
      });
      return {
        anfrage: PROJECT,
        rechnung: seeds.invoice(null),
        aktion: "freigeben",
      };
    },
    clicks: 1,
    refused: ["otto", "petra", ...OUTSIDE],
    after: () => expect(last("Invoice").number).toBeTruthy(),
  },
  {
    tool: "rechnung_ausfuehren",
    name: "stornieren",
    input: () => ({
      anfrage: PROJECT,
      rechnung: seeds.invoice("2026-1"),
      aktion: "stornieren",
      grund: "Falscher Betrag",
    }),
    clicks: 2,
    refused: ["otto", "petra", ...OUTSIDE],
  },
  {
    tool: "rechnung_ausfuehren",
    name: "verschicken",
    input: () => ({
      anfrage: PROJECT,
      rechnung: seeds.invoice("2026-1"),
      aktion: "verschicken",
    }),
    clicks: 1,
    refused: ["otto", "petra", ...OUTSIDE],
  },
  {
    tool: "rechnung_ausfuehren",
    name: "mahnen",
    input: () => ({
      anfrage: PROJECT,
      rechnung: seeds.invoice("2026-1"),
      aktion: "mahnen",
    }),
    clicks: 1,
    refused: ["otto", "petra", ...OUTSIDE],
  },
  {
    tool: "rechnung_entwerfen",
    input: () => {
      return { anfrage: PROJECT, art: "nach_arbeit" };
    },
    clicks: 0,
    refused: ["otto", "petra", ...OUTSIDE],
  },
  {
    tool: "zahlung_eintragen",
    input: () => ({
      anfrage: PROJECT,
      rechnung: seeds.invoice("2026-1"),
      betrag: "120,00",
      tag: "2026-12-01",
    }),
    clicks: 0,
    refused: ["otto", "petra", ...OUTSIDE],
    after: () => expect(last("Payment").cents).toBe(12_000),
  },
  {
    tool: "sichtbar_machen",
    input: {
      anfrage: PROJECT,
      art: "schritt",
      kennung: PRIVATE_STEP,
      fuer_alle: true,
    },
    clicks: 1,
    refused: ["otto", "petra", ...OUTSIDE],
    after: () =>
      expect(world.get("Step", PRIVATE_STEP)!.visibility).toBe("public"),
  },
  {
    tool: "projekt_abschliessen",
    input: { anfrage: PROJECT, grund: "Rest kommt später" },
    clicks: 1,
    refused: ["petra", ...OUTSIDE],
  },
  {
    tool: "firma_beauftragen",
    input: () => {
      // They worked for us once.
      seeds.job({
        submitId: oid(OTHER_PROJECT),
        state: "ended",
        acceptedAt: new Date(),
      });
      return {
        anfrage: PROJECT,
        firma: HOLZ,
        worum_geht_es: "Dachhaken setzen",
        von: "2027-02-01",
        bis: "2027-02-03",
        darf: "work",
        schritte: [STEP],
      };
    },
    clicks: 1,
    refused: ["petra", ...OUTSIDE],
    after: () => expect(last("GuestAssignment").guestCompanyId).toBe(HOLZ),
  },
  {
    tool: "firmenauftrag_aendern",
    name: "beenden",
    input: () => ({
      anfrage: PROJECT,
      auftrag: seeds.job({ state: "accepted" }),
      aktion: "beenden",
    }),
    clicks: 2,
    refused: ["petra", ...OUTSIDE],
    after: () => expect(last("GuestAssignment").state).toBe("ended"),
  },
  {
    tool: "auftrag_beantworten",
    name: "annehmen",
    who: HANNA,
    input: () => ({ auftrag: seeds.job(), aktion: "annehmen" }),
    clicks: 1,
    refused: ["petra", ...OUTSIDE],
    after: () => expect(last("GuestAssignment").state).toBe("accepted"),
  },
  {
    tool: "leute_zum_auftrag",
    who: HANNA,
    input: () => ({
      auftrag: seeds.job({ state: "accepted", acceptedAt: new Date() }),
      personen: [PEOPLE.hanna._id],
    }),
    clicks: 2,
    refused: ["petra", ...OUTSIDE],
  },
  {
    tool: "verfuegbarkeit_aendern",
    who: HANNA,
    input: { woche: [2, 2, 2, 2, 1, 0, 0] },
    clicks: 0,
    refused: ["petra", ...OUTSIDE],
  },
  {
    tool: "qualifikation_speichern",
    who: HANNA,
    input: { art: "insurance", name: "Haftpflicht", gueltig_bis: "2027-12-31" },
    clicks: 0,
    refused: ["petra", ...OUTSIDE],
    after: () => expect(last("Qualification").name).toBe("Haftpflicht"),
  },
  {
    tool: "fragebogen_entwerfen",
    input: {
      name: "Wärmepumpe",
      seiten: [
        {
          titel: "Ihr Haus",
          fragen: [
            {
              kennung: "heizung",
              art: "choice",
              titel: "Womit heizen Sie jetzt?",
              antworten: ["Gas", "Öl", "Holz"],
              pflicht: true,
            },
            { art: "number", titel: "Wohnfläche", einheit: "m²", von: 20 },
          ],
        },
      ],
    },
    clicks: 0,
    isOwn: true,
    refused: ["otto", "petra", "preis", ...OUTSIDE],
    after: () => expect(last("Questionnaire").name).toBe("Wärmepumpe"),
  },
  {
    tool: "pv_konfigurator_aendern",
    input: { name: "Dächer" },
    clicks: 0,
    isOwn: true,
    refused: ["otto", "petra", ...OUTSIDE],
    after: () => expect(last("PvConfigurator").name).toBe("Dächer"),
  },
  {
    tool: "einrichtung_aendern",
    name: "wissen",
    input: {
      teil: "wissen_fuer_assistenten",
      inhalt: { text: "Wir arbeiten in Graz." },
    },
    clicks: 1,
    isOwn: true,
    refused: ["otto", "petra", "preis", ...OUTSIDE],
  },
  {
    tool: "einrichtung_aendern",
    name: "neue Leistung",
    input: {
      teil: "leistungen",
      inhalt: { anfang: "new:klima", name: "Klimaanlage am Dach" },
    },
    clicks: 1,
    isOwn: true,
    refused: ["otto", "petra", "preis", ...OUTSIDE],
    after: () =>
      expect(
        last("CompanySetup").value.services.map(
          ({ key, isOn, isDraft }: any) => [key, isOn, isDraft]
        )
      ).toEqual([
        ["pv", true, true],
        ["klimaanlage-am-dach", false, true],
      ]),
  },
  {
    tool: "leistungen_zuordnen",
    input: { anfrage: PROJECT, dazu: ["Photovoltaik"] },
    clicks: 0,
    refused: ["petra", "preis", ...OUTSIDE],
    after: () => {
      expect(world.get("Submit", PROJECT)!.services).toEqual([
        { key: "pv", name: "Photovoltaik" },
      ]);
      // The steps of before, and those that were missing.
      expect(world.get("Step", STEP)).toBeTruthy();
      expect(world.list("Step").length).toBeGreaterThan(8);
    },
  },
  {
    tool: "etwas_anfordern",
    input: {
      anfrage: PROJECT,
      sachen: [
        {
          art: "foto",
          titel: "Dach von der Straße",
          hinweis: "Bei Tageslicht.",
        },
        {
          art: "auswahl",
          titel: "Ziegel oder Blech?",
          auswahl: ["Ziegel", "Blech"],
          von: "montageteam",
        },
      ],
    },
    clicks: 1,
    values: { "requests.0.title": "Dach vom Garten" },
    refused: ["otto", "petra", "preis", ...OUTSIDE],
    after: () => {
      expect(
        world.list("ProjectRequest").map(({ title, to }) => [title, to])
      ).toEqual([
        ["Dach vom Garten", "customer"],
        ["Ziegel oder Blech?", "crew"],
      ]);
      expect(mails.map(({ to }) => to).sort()).toEqual([
        "karl@example.com",
        "mario@example.com",
      ]);
    },
  },
  {
    tool: "anforderung_beantworten",
    who: "karl",
    input: () => ({
      anfrage: PROJECT,
      anforderung: seeds.request(),
      antwort: "Anthrazit",
    }),
    clicks: 0,
    refused: ["olga", "otto", "petra", "preis", "fremd", "mario"],
    after: () =>
      expect(last("ProjectRequest")).toMatchObject({
        state: "answered",
        answer: { text: "Anthrazit", byUserId: PEOPLE.karl._id },
      }),
  },
  ...(
    [
      ["annehmen", 0, {}, "accepted"],
      ["nochmal", 1, { grund: "Welches Grau genau?" }, "again"],
    ] as const
  ).map(
    ([aktion, clicks, more, state]): Case => ({
      tool: "anforderung_bearbeiten",
      name: aktion,
      input: () => ({
        anfrage: PROJECT,
        anforderung: seeds.request({
          state: "answered",
          answer: {
            text: "Grau",
            files: [],
            at: new Date(),
            byUserId: PEOPLE.karl._id,
          },
        }),
        aktion,
        ...more,
      }),
      clicks,
      refused: ["otto", "petra", "preis", ...OUTSIDE],
      after: () => expect(last("ProjectRequest").state).toBe(state),
    })
  ),
  ...(
    [
      ["frist", 0, { dueDate: "2099-01-31" }],
      ["erinnern", 1, { remindedOn: expect.any(String) }],
      ["zurueckziehen", 1, { state: "withdrawn" }],
    ] as const
  ).map(
    ([aktion, clicks, stored]): Case => ({
      tool: "anforderung_bearbeiten",
      name: aktion,
      input: () => ({
        anfrage: PROJECT,
        anforderung: seeds.request(),
        aktion,
        ...(aktion === "frist" && { bis: "2099-01-31" }),
      }),
      clicks,
      refused: ["otto", "petra", "preis", ...OUTSIDE],
      after: () => expect(last("ProjectRequest")).toMatchObject(stored),
    })
  ),
  {
    tool: "kunden_erinnern",
    input: () => {
      seeds.request();
      return { anfragen: [PROJECT] };
    },
    clicks: 1,
    refused: ["otto", "petra", "preis", ...OUTSIDE],
    after: () =>
      expect(mails.map(({ to }) => to)).toEqual(["karl@example.com"]),
  },
  {
    tool: "gemeinsamen_fragebogen_anlegen",
    input: { name: "Strom", leistungen: ["Photovoltaik"] },
    clicks: 0,
    isOwn: true,
    refused: ["otto", "petra", "preis", ...OUTSIDE],
    after: () => expect(last("Questionnaire").name).toBe("Strom"),
  },
  {
    tool: "einrichtung_aendern",
    name: "rollen",
    input: {
      teil: "rollen",
      inhalt: { name: "Lager", description: "", rights: ["submit:*"] },
    },
    clicks: 2,
    isOwn: true,
    refused: ["otto", "petra", "preis", ...OUTSIDE],
  },
  {
    tool: "funktion_schalten",
    input: { schluessel: "offers", an: false },
    clicks: 1,
    isOwn: true,
    refused: ["otto", "petra", "preis", ...OUTSIDE],
  },
  {
    tool: "firmendaten_aendern",
    input: { felder: { city: "Graz" } },
    clicks: 1,
    isOwn: true,
    refused: ["otto", "petra", "preis", ...OUTSIDE],
  },
  {
    tool: "montageregeln_aendern",
    input: { aenderung: { workingWeekdays: [1, 2, 3, 4] } },
    clicks: 1,
    isOwn: true,
    refused: ["otto", "petra", "preis", ...OUTSIDE],
  },
  {
    tool: "vorlage_aendern",
    name: "kopieren",
    input: { vorlage: "standard", aktion: "kopieren" },
    clicks: 0,
    isOwn: true,
    refused: ["otto", "petra", "preis", ...OUTSIDE],
  },
  {
    tool: "mitarbeiter_einladen",
    input: { vorname: "Nina", nachname: "Neu", als: "office" },
    options: { text: "Lade nina@example.com ein" },
    clicks: 2,
    isOwn: true,
    refused: ["otto", "petra", "preis", ...OUTSIDE],
  },
  {
    tool: "mitarbeiter_rechte",
    input: { person: PEOPLE.petra._id, rechte: ["submit:*", "all:submits"] },
    clicks: 2,
    refused: ["otto", "petra", "preis", ...OUTSIDE],
    after: () =>
      expect(world.get("User", PEOPLE.petra._id)!.accessRights).toContain(
        "all:submits"
      ),
  },
  {
    tool: "mitarbeiter_entfernen",
    input: { person: PEOPLE.petra._id },
    clicks: 2,
    refused: ["otto", "petra", "preis", ...OUTSIDE],
  },
  {
    tool: "zugriff_entscheiden",
    name: "geben",
    input: () => ({ zugriffsanfrage: seeds.accessRequest(), geben: true }),
    clicks: 2,
    refused: ["petra", ...OUTSIDE],
  },
  {
    tool: "projekt_beteiligte",
    name: "herausnehmen",
    input: {
      anfrage: PROJECT,
      aktion: "herausnehmen",
      person: PEOPLE.mario._id,
    },
    clicks: 2,
    refused: ["petra", ...OUTSIDE],
    after: () => expect(world.get("Submit", PROJECT)!.members).toEqual([]),
  },
  {
    tool: "projekt_beteiligte",
    name: "einladen",
    input: { anfrage: PROJECT, aktion: "einladen", name: "Nina Neu" },
    options: { text: "Lade nina@example.com in das Projekt ein" },
    clicks: 2,
    refused: ["petra", ...OUTSIDE],
  },
  {
    tool: "montageteam_aendern",
    input: { name: "Team Nord" },
    clicks: 1,
    isOwn: true,
    refused: ["otto", "petra", "preis", ...OUTSIDE],
    after: () => expect(last("Team").name).toBe("Team Nord"),
  },
  {
    tool: "pruefliste_abhaken",
    input: { punkt: `noStep:${"0".repeat(22)}12` },
    clicks: 0,
    refused: ["preis", ...OUTSIDE],
  },
  {
    tool: "abnahme_vorbereiten",
    input: {
      anfrage: PROJECT,
      tag: "2026-12-01",
      ergebnis: "withDefects",
      maengel: [{ text: "Kabel hängt", bis: "2026-12-20" }],
    },
    clicks: 0,
    refused: ["petra", "karl", "fremd"],
    after: () =>
      expect(last("Acceptance").defects).toMatchObject([
        { text: "Kabel hängt" },
      ]),
  },
  {
    tool: "mitteilungen_aendern",
    input: { aktion: "stumm", anfrage: PROJECT },
    clicks: 0,
    refused: ["petra", "fremd"],
  },
  {
    tool: "betreiber_fragen",
    who: HANNA,
    input: { text: "Wie lade ich jemanden ein?" },
    clicks: 1,
    refused: ["petra"],
    after: () => expect(last("HelpRequest").entries).toHaveLength(1),
  },
  {
    tool: "loeschen",
    name: "anfrage",
    input: { art: "anfrage", anfrage: PROJECT },
    clicks: 2,
    refused: ["otto", "petra", "preis", ...OUTSIDE],
    after: () => expect(world.get("Submit", PROJECT)).toBeUndefined(),
  },
  {
    tool: "loeschen",
    name: "schritt",
    input: { art: "schritt", anfrage: PROJECT, eintrag: PRIVATE_STEP },
    clicks: 2,
    refused: ["petra", "preis", ...OUTSIDE],
    after: () => expect(world.get("Step", PRIVATE_STEP)).toBeUndefined(),
  },
  {
    tool: "loeschen",
    name: "freie aufgabe",
    input: () => ({ art: "freie_aufgabe", eintrag: seeds.task() }),
    clicks: 2,
    refused: ["petra", "preis", ...OUTSIDE],
    after: () => expect(world.list("Task")).toEqual([]),
  },
  {
    tool: "loeschen",
    name: "rechnungsentwurf",
    input: () => ({
      art: "rechnungsentwurf",
      anfrage: PROJECT,
      eintrag: seeds.invoice(null),
    }),
    clicks: 2,
    refused: ["otto", "petra", ...OUTSIDE],
    after: () => expect(world.list("Invoice")).toEqual([]),
  },
  {
    tool: "loeschen",
    name: "zahlung",
    input: () => {
      const invoiceId = seeds.invoice("2026-1");
      return {
        art: "zahlung",
        anfrage: PROJECT,
        teil_von: invoiceId,
        eintrag: seeds.payment(invoiceId),
      };
    },
    clicks: 2,
    refused: ["otto", "petra", ...OUTSIDE],
    after: () => expect(world.list("Payment")).toEqual([]),
  },
  {
    tool: "kontakte_zusammenfuehren",
    input: async () => {
      const [bleibt, ...dazu] = await contactIds();
      return { bleibt, dazu };
    },
    clicks: 1,
    refused: ["petra", "preis", ...OUTSIDE],
    after: () =>
      expect(
        world.list("Contact").filter(({ mergedInto }) => !mergedInto)
      ).toHaveLength(1),
  },
  {
    tool: "felder_ausfuellen",
    input: async () => {
      await done("olga", "einrichtung_aendern", {
        teil: "eigene_felder",
        inhalt: {
          target: "project",
          type: "text",
          label: "Zählernummer",
          seenBy: ["office"],
          changedBy: ["office"],
        },
      });
      const { text } = await askIn(world, "olga", "alltag_lesen", {
        was: "eigene_felder",
        anfrage: PROJECT,
      });
      const [, feld] = /"feld":"([^"]+)"/.exec(text)!;
      return { anfrage: PROJECT, werte: [{ feld, wert: "A 17" }] };
    },
    clicks: 0,
    refused: ["petra", ...OUTSIDE],
  },
  {
    tool: "eingangsrechnung_beantworten",
    name: "freigeben",
    input: () => ({ rechnung: seeds.incoming(), aktion: "freigeben" }),
    clicks: 1,
    refused: ["otto", "petra", ...OUTSIDE],
    after: () => expect(last("IncomingInvoice").state).toBe("approved"),
  },
  {
    tool: "angebot_ausfuehren",
    name: "freigeben",
    input: () => ({
      anfrage: PROJECT,
      angebot: seeds.offer("draft"),
      aktion: "freigeben",
    }),
    clicks: 1,
    refused: ["otto", "petra", ...OUTSIDE],
    after: () => expect(last("Offer").release.state).toBe("released"),
  },
  {
    tool: "angebot_ausfuehren",
    name: "senden",
    input: () => ({
      anfrage: PROJECT,
      angebot: seeds.offer("released"),
      aktion: "senden",
    }),
    clicks: 1,
    refused: ["otto", "petra", ...OUTSIDE],
    after: () =>
      expect(mails.map(({ to }) => to)).toContain("karl@example.com"),
  },
  {
    tool: "unterlagen_freigeben",
    input: () => {
      seeds.paper();
      return { anfrage: PROJECT, was: "workInstruction" };
    },
    clicks: 1,
    refused: ["otto", "petra", ...OUTSIDE],
    after: () => expect(last("WorkDocument").release.state).toBe("released"),
  },
  {
    tool: "auftrag_verrechnen",
    who: HANNA,
    input: () => ({
      auftrag: seeds.job({ state: "accepted", acceptedAt: new Date() }),
      aktion: "entwurf",
    }),
    clicks: 0,
    refused: ["petra", ...OUTSIDE],
  },
  {
    tool: "fragebogen_veroeffentlichen",
    input: async () => {
      await done("olga", "einrichtung_aendern", {
        teil: "fragebogen_websites",
        inhalt: {
          websites: ["https://muster.at"],
          privacyUrl: "https://muster.at/datenschutz",
        },
      });
      return { fragebogen: await newForm(), aktion: "veroeffentlichen" };
    },
    clicks: 1,
    refused: ["otto", "petra", "preis", ...OUTSIDE],
    after: () => expect(last("Questionnaire").publishedVersion).toBe(1),
  },
  {
    tool: "vorlage_aendern",
    name: "schritt weg",
    input: async () => {
      const { key, steps } = await newTemplate();
      return { vorlage: key, aktion: "schritt_weg", schritt: steps[1].key };
    },
    clicks: 2,
    refused: ["otto", "petra", "preis", ...OUTSIDE],
  },
  {
    tool: "einstellung_zurueckholen",
    input: async () => {
      for (const text of ["Alt.", "Neu."]) {
        await done("olga", "einrichtung_aendern", {
          teil: "wissen_fuer_assistenten",
          inhalt: { text },
        });
      }
      return { stand: String(world.list("SettingsVersion")[0]._id) };
    },
    clicks: 2,
    refused: ["otto", "petra", "preis", ...OUTSIDE],
  },
  {
    tool: "einrichtung_aendern",
    name: "regel mit E-Mail an Kunden",
    input: {
      teil: "regeln",
      inhalt: {
        name: "Willkommen",
        isOn: true,
        trigger: { kind: "event", event: "submitCreated" },
        conditions: [],
        actions: [
          {
            kind: "mail",
            to: "customer",
            subject: "Hallo",
            body: "Danke für Ihre Anfrage.",
          },
        ],
      },
    },
    clicks: 2,
    isOwn: true,
    refused: ["otto", "petra", "preis", ...OUTSIDE],
  },
  {
    tool: "ablauf_aendern",
    name: "neu, immer als Entwurf",
    input: { inhalt: { ...WALLBOX, isOn: true, isDraft: false } },
    clicks: 1,
    isOwn: true,
    refused: ["otto", "petra", "preis", ...OUTSIDE],
    after: () =>
      expect(ownProcesses()).toEqual([
        expect.objectContaining({
          name: WALLBOX.name,
          isOn: false,
          isDraft: true,
        }),
      ]),
  },
  {
    tool: "ablauf_aendern",
    name: "einschalten, schreibt Kunden an",
    input: async () => {
      await done("olga", "ablauf_aendern", { inhalt: WALLBOX });
      return { ablauf: ownProcesses()[0].id, an: true };
    },
    clicks: 2,
    refused: ["otto", "petra", "preis", ...OUTSIDE],
    after: () =>
      expect(ownProcesses()[0]).toMatchObject({ isOn: true, isDraft: false }),
  },
  {
    tool: "ablauf_aendern",
    name: "entfernen",
    input: async () => {
      await flows.set([flowOf([taskFor("eins")])]);
      return { ablauf: "ablauf", entfernen: true };
    },
    clicks: 2,
    refused: ["otto", "petra", "preis", ...OUTSIDE],
    after: () => expect(ownProcesses()).toEqual([]),
  },
  {
    tool: "ablauf_aendern",
    name: "alle anhalten",
    input: { alle_anhalten: true },
    clicks: 1,
    isOwn: true,
    refused: ["otto", "petra", "preis", ...OUTSIDE],
  },
  {
    tool: "ablauf_steuern",
    name: "starten",
    input: async () => {
      await flows.set([flowOf([approval("frage")], byHand)]);
      return { anfrage: PROJECT, aktion: "starten", ablauf: "ablauf" };
    },
    clicks: 1,
    refused: ["otto", "petra", "preis", ...OUTSIDE],
    after: () => expect(flows.runs()).toMatchObject([{ state: "waiting" }]),
  },
  {
    tool: "ablauf_steuern",
    name: "zustimmen",
    input: async () => ({
      anfrage: PROJECT,
      lauf: await waitingRun(byHand),
      aktion: "zustimmen",
    }),
    clicks: 1,
    refused: ["otto", "petra", "preis", ...OUTSIDE],
    after: () => expect(flows.tasks()).toContain("Aufgabe danach"),
  },
  {
    tool: "ablauf_steuern",
    name: "abbrechen",
    input: async () => ({
      anfrage: PROJECT,
      lauf: await waitingRun(byHand),
      aktion: "abbrechen",
    }),
    clicks: 2,
    refused: ["otto", "petra", "preis", ...OUTSIDE],
    after: () => expect(flows.runs()).toMatchObject([{ state: "stopped" }]),
  },
  {
    tool: "ablauf_steuern",
    name: "laufende beenden",
    input: async () => {
      await waitingRun(byHand);
      return { aktion: "laufende_beenden", ablauf: "ablauf" };
    },
    clicks: 2,
    refused: ["otto", "petra", "preis", ...OUTSIDE],
    after: () => expect(flows.runs()).toMatchObject([{ state: "stopped" }]),
  },
  {
    tool: "paket_wechseln",
    who: HANNA,
    input: async () => {
      const paket = seeds.plans();
      await askIn(world, HANNA, "abo_lesen", { was: "paket" });
      return { paket };
    },
    clicks: 1,
    refused: ["otto", "petra", ...OUTSIDE],
    after: () =>
      expect([
        last("Subscription").planName,
        last("Subscription").planned?.planName,
      ]).toContain("Gross"),
  },
  {
    tool: "unterschriebenes_schicken",
    input: () => ({ anfrage: PROJECT, unterschrift: seeds.signed() }),
    clicks: 1,
    refused: ["petra", "karl", "fremd"],
  },
  {
    tool: "firmenfrage_beantworten",
    input: async () => {
      await done(HANNA, "betreiber_fragen", { text: "Wo ist das Menü?" });
      return { frage: String(last("HelpRequest")._id), text: "Links oben." };
    },
    clicks: 1,
    refused: ["otto", "petra", "preis", ...OUTSIDE],
    after: () => expect(last("HelpRequest").entries).toHaveLength(2),
  },
  {
    tool: "loeschen",
    name: "angebotsentwurf",
    input: () => ({
      art: "angebotsentwurf",
      anfrage: PROJECT,
      eintrag: seeds.offer("draft"),
    }),
    clicks: 2,
    refused: ["otto", "petra", ...OUTSIDE],
    after: () => expect(world.list("Offer")).toEqual([]),
  },
  {
    tool: "loeschen",
    name: "unterlage",
    input: () => ({
      art: "unterlage",
      anfrage: PROJECT,
      eintrag: seeds.paper(),
    }),
    clicks: 2,
    refused: ["petra", ...OUTSIDE],
    after: () => expect(world.list("WorkDocument")).toEqual([]),
  },
  {
    tool: "loeschen",
    name: "fragebogen",
    input: async () => ({ art: "fragebogen", eintrag: await newForm() }),
    clicks: 2,
    refused: ["otto", "petra", "preis", ...OUTSIDE],
    after: () => expect(world.list("Questionnaire")).toEqual([]),
  },
  {
    tool: "loeschen",
    name: "pv-konfigurator",
    input: async () => ({
      art: "pv_konfigurator",
      eintrag: (await done("olga", "pv_konfigurator_aendern", { name: "Dach" }))
        .id,
    }),
    clicks: 2,
    refused: ["otto", "petra", ...OUTSIDE],
    after: () => expect(world.list("PvConfigurator")).toEqual([]),
  },
  {
    tool: "loeschen",
    name: "vorlage",
    input: async () => ({
      art: "vorlage",
      eintrag: (await newTemplate()).key,
    }),
    clicks: 2,
    refused: ["otto", "petra", "preis", ...OUTSIDE],
    after: () => expect(world.list("StepTemplate")).toEqual([]),
  },
  {
    tool: "loeschen",
    name: "qualifikation",
    who: HANNA,
    input: async () => {
      await done(HANNA, "qualifikation_speichern", {
        art: "course",
        name: "Höhenarbeit",
      });
      return {
        art: "qualifikation",
        eintrag: String(last("Qualification")._id),
      };
    },
    clicks: 2,
    refused: ["petra", ...OUTSIDE],
    after: () => expect(world.list("Qualification")).toEqual([]),
  },
  {
    tool: "loeschen",
    name: "abnahmeprotokoll",
    input: async () => {
      await done("mario", "abnahme_vorbereiten", { anfrage: PROJECT });
      return {
        art: "abnahmeprotokoll",
        anfrage: PROJECT,
        eintrag: String(last("Acceptance")._id),
      };
    },
    clicks: 2,
    refused: ["petra", "karl", "fremd"],
    after: () => expect(world.list("Acceptance")).toEqual([]),
  },
  {
    tool: "loeschen",
    name: "materialzeile",
    input: () => ({
      art: "materialzeile",
      anfrage: PROJECT,
      eintrag: seeds.materialLine(),
    }),
    clicks: 2,
    refused: ["petra", ...OUTSIDE],
    after: () => expect(last("BillOfMaterials").lines).toEqual([]),
  },
  {
    tool: "loeschen",
    name: "arbeitszeit",
    input: () => ({
      art: "arbeitszeit",
      anfrage: PROJECT,
      eintrag: seeds.workTime(),
    }),
    clicks: 2,
    refused: ["petra", "karl", "fremd"],
    after: () => expect(world.list("WorkTime")).toEqual([]),
  },
  {
    tool: "loeschen",
    name: "zusatzleistung",
    input: () => ({
      art: "zusatzleistung",
      anfrage: PROJECT,
      eintrag: seeds.extraService(),
    }),
    clicks: 2,
    refused: ["petra", "karl", "fremd"],
    after: () => expect(world.list("ExtraService")).toEqual([]),
  },
  {
    tool: "loeschen",
    name: "eigene nachricht",
    who: "mario",
    input: () => ({
      art: "nachricht",
      anfrage: PROJECT,
      eintrag: seeds.message("mario"),
    }),
    clicks: 2,
    refused: ["otto", "petra", "karl", "fremd"],
    after: () => expect(last("Message").deletedAt).toBeTruthy(),
  },
  {
    tool: "loeschen",
    name: "datei",
    input: () => ({
      art: "datei",
      anfrage: PROJECT,
      eintrag: seeds.file(seeds.folder()),
    }),
    clicks: 2,
    refused: ["petra", ...OUTSIDE],
    after: () => expect(world.list("Asset")).toEqual([]),
  },
  {
    tool: "loeschen",
    name: "einladung",
    input: () => ({
      art: "einladung",
      anfrage: PROJECT,
      eintrag: seeds.invited(),
    }),
    clicks: 2,
    refused: ["petra", ...OUTSIDE],
    after: () => expect(world.get("Submit", PROJECT)!.members).toHaveLength(1),
  },
  {
    tool: "gespraech_aendern",
    name: "umbenennen",
    input: async () => ({
      kennung: await seeds.pastChat("olga"),
      name: "Dach von Karl",
    }),
    clicks: 0,
    // Everybody has their own, and nobody those of others.
    refused: ["otto", "petra", "preis", ...OUTSIDE],
    after: () => expect(last("AssistantPastChat").title).toBe("Dach von Karl"),
  },
  {
    tool: "gespraech_aendern",
    name: "löschen",
    who: "karl",
    input: async () => ({
      kennung: await seeds.pastChat("karl"),
      loeschen: true,
    }),
    clicks: 2,
    refused: ["olga", "otto", "petra", "preis", "fremd", "mario"],
    after: () => expect(world.list("AssistantPastChat")).toEqual([]),
  },
  {
    tool: "gespraeche_behalten",
    name: "länger",
    input: { andere: "7y" },
    clicks: 1,
    isOwn: true,
    refused: ["otto", "petra", "preis", ...OUTSIDE],
  },
  {
    tool: "gespraeche_behalten",
    name: "kürzer",
    input: async () => {
      await seeds.pastChat("karl");
      last("AssistantPastChat").lastAt = new Date("2020-01-01");
      return { projekt: "1y" };
    },
    clicks: 2,
    isOwn: true,
    refused: ["otto", "petra", "preis", ...OUTSIDE],
    after: () =>
      expect(last("AssistantPastChat").expiresAt.getTime()).toBeLessThan(
        Date.now()
      ),
  },
  {
    tool: "gespraeche_behalten",
    name: "ein Projekt",
    input: { anfrage: PROJECT, projekt: "30d" },
    clicks: 2,
    refused: ["otto", "petra", "preis", ...OUTSIDE],
    after: () =>
      expect(world.get("Submit", PROJECT)!.assistantKeep).toBe("30d"),
  },
];

const inputOf = async ({ input }: Case) =>
  (typeof input === "function" ? await input() : input) as Record<
    string,
    unknown
  >;

it("every tool that proposes something has a line, here or with the older ones", () => {
  const proposing = TOOLS.filter(({ tool }) => tool.kind === "propose").map(
    ({ tool }) => tool.name
  );
  expect(
    Array.from(
      new Set([...CASES.map(({ tool }) => tool), ...OLDER_PROPOSALS])
    ).sort()
  ).toEqual(Array.from(new Set(proposing)).sort());
});

describe.each(
  CASES.map((entry) => [`${entry.tool} ${entry.name ?? ""}`, entry] as const)
)("%s", (_name, entry) => {
  const { tool, who = "olga", clicks, options, values, after } = entry;
  const refused = entry.refused ?? OUTSIDE;

  it("is a card that says what it does, and one click carries it out", async () => {
    const input = await inputOf(entry);
    const before = stored();
    const card = await cardOf(who, tool, input, options);
    expect(stored()).toBe(before);
    const weight = asksTwice(card) ? 2 : isWeighty(card) ? 1 : 0;
    expect(weight).toBe(clicks);
    if (clicks) {
      expect(card.meaning).toMatchObject({
        what: expect.stringMatching(/\.$/),
        who: expect.stringMatching(/\.$/),
        undo: expect.stringMatching(/\.$/),
      });
      expect(card.verb).toMatch(/^[A-ZÄÖÜ][^ ]+( [^ ]+)*$/);
    }
    const { status, body } = await clickIn(world, who, card, values);
    expect([
      status,
      body?.error,
      body?.fields,
      body?.data?.problem ?? undefined,
    ]).toEqual([
      expect.toSatisfy((code: number) => code < 300),
      undefined,
      undefined,
      undefined,
    ]);
    after?.();
  });

  it("speaks English on an English page", async () => {
    const input = await inputOf(entry);
    const card = await runInLanguage("en", () =>
      cardOf(who, tool, input, options)
    );
    expect(germanOnCard(card, [input, stored(), THEIR_WORDS])).toEqual([]);
  });

  it("is refused for whoever may not, by the tool and by the route", async () => {
    const input = await inputOf(entry);
    const card = await cardOf(who, tool, input, options);
    const before = stored();
    for (const person of refused) {
      const answer = await askIn(world, person, tool, input, options);
      expect([person, answer.isError, answer.drafts]).toEqual([
        person,
        true,
        [],
      ]);
      mails.length = 0;
      await clickIn(world, person, card, values);
      // Whoever may change something else there gets an answer, but this stays.
      expect([person, stored() === before, mails]).toEqual([person, true, []]);
    }
  });

  it("reaches nothing of another company", async () => {
    const input = await inputOf(entry);
    const card = await cardOf(who, tool, input, options);
    const other: Asker = nameOf(who) === "hanna" ? "olga" : HANNA;
    const before = stored();
    const answer = await askIn(world, other, tool, input, options);
    expect(answer.isError).toBe(!entry.isOwn);
    expect(stored()).toBe(before);
    if (!entry.isOwn) {
      const { status } = await clickIn(world, other, card, values);
      expect(status).toBeGreaterThanOrEqual(400);
      expect(stored()).toBe(before);
    }
  });
});
