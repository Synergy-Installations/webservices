import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FEATURE_KEYS } from "@com.synergy/frontend-backend-dashboard/platform/features";
import { TOOLS } from "../../../app/[locale]/api/dashboard/assistant/_tools";
import {
  askIn,
  type Asker,
  doneIn,
  isOlderReading,
  partsOf,
} from "../testing/areas";
import { type Seeds, seedsOf } from "../testing/areaSeeds";
import {
  createWorld,
  HOLZ,
  PROJECT,
  type Person,
  type World,
} from "./dailyWorld";
import { process as flowOf, Processes, taskFor } from "./processWorld";

vi.hoisted(() => {
  process.env.MONGODB_URI = "mongodb://not-used.invalid/test";
});
vi.mock("@clerk/nextjs/server", async () =>
  (await import("./dailyWorld")).clerk()
);
vi.mock(
  "../../../../../../packages/frontend/backend/dashboard/src/helper/api/email/sendDashboardMail",
  async () => (await import("./dailyWorld")).mailer()
);
// Eight people and one real route for each: slow while other checks run.
vi.setConfig({ testTimeout: 60_000 });

let world: World;
let seeds: Seeds;
beforeAll(async () => {
  world = await createWorld();
  seeds = seedsOf(world);
}, 120_000);

const { appSignIn: _, ...ON } = Object.fromEntries(
  FEATURE_KEYS.map((key) => [key, true as const])
);
beforeEach(async () => {
  await world.reset();
  await world.setSwitches(ON);
  await world.setSwitches(ON, HOLZ);
});

const HANNA: Asker = ["hanna", HOLZ];
/**
 * olga: administrator. otto: office. petra: may read projects. preis: prices.
 * mario: Montageteam. karl: customer. fremd: an account, nothing else.
 * hanna: administrator of another company.
 */
const PEOPLE_ASKING: Asker[] = [
  "olga",
  "otto",
  "petra",
  "preis",
  "mario",
  "karl",
  "fremd",
  HANNA,
];

interface Reading {
  tool: string;
  was?: string;
  /** Who gets an answer. Hanna asks in her own company, with ids of this one. */
  gets: string;
  input?: Record<string, unknown> | (() => unknown);
}

const EVERYBODY = "olga otto petra preis mario karl fremd hanna";
const ADMINS = "olga hanna";
const PERIOD = { von: "2026-12-01", bis: "2026-12-31" };

const ACCEPTED = { state: "accepted", acceptedAt: new Date() };

const newForm = async (): Promise<string> =>
  (
    await doneIn(world, "olga", "fragebogen_entwerfen", {
      name: "Wärmepumpe",
      vorlage: "heatPump",
    })
  ).id;

const parts = (
  tool: string,
  entries: Record<string, string | [string, Reading["input"]]>
): Reading[] =>
  Object.entries(entries).map(([was, entry]) => {
    const [gets, input] = [entry].flat() as [string, Reading["input"]];
    return { tool, was, gets, input };
  });

const READINGS: Reading[] = [
  { tool: "ueberall_suchen", gets: EVERYBODY, input: { suche: "Karl" } },
  { tool: "angebote_lesen", gets: "olga karl" },
  { tool: "material_lesen", gets: "olga otto mario" },
  { tool: "arbeit_lesen", gets: "olga otto mario karl" },
  { tool: "unterlagen_lesen", gets: "olga otto mario" },
  { tool: "abschluss_lesen", gets: "olga otto karl" },
  { tool: "personen_lesen", gets: "olga otto mario karl" },
  { tool: "verlauf_lesen", gets: ADMINS },
  { tool: "was_noch_fehlt", gets: "olga otto mario karl" },
  { tool: "warten_auf_kunden", gets: "olga otto petra hanna" },
  ...parts("unterschriften_lesen", { alles: "olga otto mario karl" }),
  ...parts("alltag_lesen", {
    heute: EVERYBODY,
    ruhige_projekte: "olga otto petra hanna",
    alle_aufgaben: "olga otto mario",
    erledigte_aufgaben: "olga otto mario",
    zustaendige: "olga otto mario",
    mitteilungen: EVERYBODY,
    eigene_felder: "olga otto mario karl",
  }),
  ...parts("kontakte_lesen", {
    liste: "olga otto hanna",
    einer: [
      "olga otto",
      async () => {
        await askIn(world, "olga", "kontakte_lesen", { was: "liste" });
        return { kennung: String(world.list("Contact")[0]._id) };
      },
    ],
    doppelte: "olga otto hanna",
  }),
  ...parts("importe_lesen", {
    liste: ADMINS,
    einer: ["olga", () => ({ kennung: seeds.importRun() })],
    vorschau: ["olga", () => ({ kennung: seeds.importRun() })],
  }),
  { tool: "liste_hochladen", gets: ADMINS },
  ...parts("gespraeche_lesen", {
    liste: EVERYBODY,
    // Each asks for the one of Karl.
    eines: ["karl", async () => ({ kennung: await seeds.pastChat("karl") })],
    dieses: EVERYBODY,
  }),
  ...parts("geld_lesen", {
    offene_und_bezahlte: "olga preis hanna",
    zahlungen_einer_anfrage: "olga",
    rechnungen_einer_anfrage: "olga",
    eingangsrechnungen: "olga preis hanna",
  }),
  ...parts("partnerfirmen_lesen", {
    firmen_einer_anfrage: "olga",
    bekannte_firmen: "olga otto petra hanna",
    freie_tage_einer_firma: [
      "olga otto petra",
      () => {
        seeds.job(ACCEPTED);
        return { firma: HOLZ };
      },
    ],
    // Jobs of the own company, or an empty list.
    unsere_auftraege: EVERYBODY,
    auftragskalender: "hanna",
    rechnungen_zum_auftrag: ["hanna", () => ({ kennung: seeds.job(ACCEPTED) })],
    verfuegbarkeit: "hanna",
    qualifikationen: "hanna",
    projekte_als_kunde: "olga mario hanna",
  }),
  ...parts("auswertung_lesen", {
    auswertung: ["olga preis hanna", PERIOD],
    pruefliste: "olga otto petra hanna",
    dateizugriffe: ADMINS,
    foerderungen: "olga preis hanna",
  }),
  ...parts("frageboegen_lesen", {
    alle: ADMINS,
    einer: ["olga", async () => ({ kennung: await newForm() })],
    zahlen: ["olga", async () => ({ kennung: await newForm() })],
    fragen: ADMINS,
    pv_konfiguratoren: ADMINS,
    pv_konfigurator: [
      "olga",
      async () => {
        await doneIn(world, "olga", "pv_konfigurator_aendern", {
          name: "Unser Dach",
        });
        return { kennung: String(world.list("PvConfigurator")[0]._id) };
      },
    ],
  }),
  ...parts("einrichtung_lesen", {
    menue: ADMINS,
    leistungen: ADMINS,
    eine_leistung: [ADMINS, { suche: "new:klima" }],
    eigene_felder: ADMINS,
    rollen: ADMINS,
    texte: ADMINS,
    regeln: ADMINS,
    wissen_fuer_assistenten: ADMINS,
    fragebogen_websites: ADMINS,
    mitteilungen: ADMINS,
    ein_text: [ADMINS, { suche: "offer" }],
    funktionen: ADMINS,
    firmendaten: ADMINS,
    montagekalender: ADMINS,
    rundgang: ADMINS,
    vorlagen: "olga otto petra hanna",
    eine_vorlage: ["olga otto petra hanna", { suche: "standard" }],
    verlauf: ADMINS,
  }),
  ...parts("ablaeufe_lesen", {
    im_projekt: "olga otto",
    liste: ADMINS,
    einer: [
      "olga",
      async () => {
        await new Processes(world).set([flowOf([taskFor("eins")])]);
        return { suche: "ablauf" };
      },
    ],
    protokoll: ADMINS,
    haengt: ADMINS,
  }),
  ...parts("mitarbeiter_lesen", {
    personen: ADMINS,
    teams: "olga mario hanna",
    // The ones the person may decide about; for most an empty list.
    zugriffsanfragen: EVERYBODY,
    rechte_im_projekt: "olga otto mario karl",
  }),
  ...parts("abo_lesen", {
    paket: "hanna",
    pakete: "hanna",
    verbrauch_claude: ADMINS,
  }),
  ...parts("hilfe_lesen", {
    themen: EVERYBODY,
    thema: [EVERYBODY, { suche: "konto" }],
    meine_fragen: "hanna",
    neues: "olga mario hanna",
  }),
  // Each the chapters of their own; for a stranger there are none.
  { tool: "rundgang_zeigen", gets: EVERYBODY },
  ...parts("betreiber_lesen", {
    firmen: "olga",
    eine_firma: ["olga", { firma: HOLZ }],
    abos: "olga",
    einnahmen: "olga",
    pakete: "olga",
    betrieb: "olga",
    fragen: "olga",
    neuigkeiten: "olga",
  }),
];

const toolNamed = (name: string) =>
  TOOLS.find(({ tool }) => tool.name === name)!.tool;
const shapeOf = (tool: string): object =>
  (toolNamed(tool).input as unknown as { shape: object }).shape;

it("everything there is to read has a line, here or with the older ones", () => {
  const names = TOOLS.filter(
    ({ tool, area }) => tool.kind === "read" && (area || !isOlderReading(tool))
  ).flatMap(({ tool }) =>
    partsOf(tool).length
      ? partsOf(tool).map((was) => `${tool.name} ${was}`)
      : tool.name
  );
  expect(
    READINGS.map(({ tool, was }) => [tool, was].filter(Boolean).join(" "))
      // Asks for a type of work and a length: assistantRights.test.ts.
      .concat("freie_tage")
      .sort()
  ).toEqual(Array.from(new Set(names)).sort());
});

it.each(
  READINGS.map(
    (entry) => [`${entry.tool} ${entry.was ?? ""}`.trim(), entry] as const
  )
)("%s", async (_name, { tool, was, gets, input }) => {
  const wanted = typeof input === "function" ? await input() : input;
  const answers = [];
  for (const who of PEOPLE_ASKING) {
    const answer = await askIn(world, who, tool, {
      ...(was ? { was } : {}),
      ...("anfrage" in shapeOf(tool) ? { anfrage: PROJECT } : {}),
      ...(wanted as object),
    });
    if (!answer.isError) answers.push([who].flat()[0] as Person);
    // Whatever it says: a refusal names nothing, an answer no secret.
    if (answer.isError) expect(answer.text).not.toMatch(/Karl|Holz|Muster/);
    expect(answer.text).not.toMatch(/@|\+43|AT\d{2} ?\d{4}|ATU\d/);
    expect(answer.drafts).toEqual([]);
  }
  expect(answers.join(" ")).toBe(gets);
});

it("the search finds for each only what they may see", async () => {
  const finds = [];
  for (const who of PEOPLE_ASKING) {
    const { text } = await askIn(world, who, "ueberall_suchen", {
      suche: "Karl",
    });
    if (text.includes(PROJECT)) finds.push([who].flat()[0]);
  }
  expect(finds.join(" ")).toBe("olga otto mario karl");
});

it("the customer hears of an offer that waits for them", async () => {
  const before = await askIn(world, "karl", "was_noch_fehlt", {
    anfrage: PROJECT,
  });
  expect(before.text).not.toContain("ansehen und beantworten");
  seeds.offer("sent");
  const after = await askIn(world, "karl", "was_noch_fehlt", {
    anfrage: PROJECT,
  });
  expect(after.text).toContain("ansehen und beantworten");
  expect(after.text).toContain(`/dashboard/submits/${PROJECT}/angebot`);
});

describe("Hanna, who asks in her own company", () => {
  it("finds nothing of the other one, whatever she reads", async () => {
    const found: string[] = [];
    for (const { tool, was } of READINGS) {
      const answer = await askIn(world, HANNA, tool, {
        ...(was ? { was } : {}),
        ...(tool === "ueberall_suchen" ? { suche: "Karl" } : {}),
        ...(was === "auswertung" ? PERIOD : {}),
      });
      if (/Karl|Berta|Olga|Mario|000000000000000000000011/.test(answer.text)) {
        found.push(`${tool} ${was}: ${answer.text.slice(0, 200)}`);
      }
    }
    expect(found).toEqual([]);
  });
});
