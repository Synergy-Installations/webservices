/**
 * The papers for the site and their sections — pure. Every value is a text
 * that the office can change; `prefill.ts` fills in what the project already
 * knows. Keys are stored: rename a label, never a key.
 *
 * Projects with other „Leistungen“ than Photovoltaik get a section for each
 * of them (serviceSheets.ts); without these everything is as it stands here.
 */
import {
  isWithoutPlant,
  otherServices,
  type PaperService,
  REPORT_CLOSING,
  serviceSections,
} from "./serviceSheets";

export interface PaperField {
  key: string;
  label: string;
  /** One line, a text, or one entry per line. */
  kind: "line" | "text" | "list";
  /** In the empty field. */
  placeholder?: string;
  /** Claude may draft it. Never for fields with contact data. */
  drafted?: true;
  /** What is filled in is only a start: everybody changes it. */
  isStart?: true;
}

export interface PaperSection {
  key: string;
  title: string;
  fields: readonly PaperField[];
  /** Photos can be put below it. */
  photos?: true;
}

export interface PaperDefinition {
  label: string;
  /** What it is for, in one sentence. */
  description: string;
  landscape?: true;
  sections: readonly PaperSection[];
  /** Always at the end; not to be changed. */
  closing?: string;
}

const line = (
  key: string,
  label: string,
  placeholder?: string
): PaperField => ({
  key,
  label,
  kind: "line",
  placeholder,
});
const text = (
  key: string,
  label: string,
  placeholder?: string
): PaperField => ({ key, label, kind: "text", placeholder });
const list = (
  key: string,
  label: string,
  placeholder?: string
): PaperField => ({ key, label, kind: "list", placeholder });
const drafted = (field: PaperField): PaperField => ({
  ...field,
  drafted: true,
});

const PROJECT: PaperSection = {
  key: "project",
  title: "Projekt",
  fields: [
    line("project", "Projekt"),
    line("customer", "Kunde"),
    text("address", "Adresse der Baustelle"),
    line("appointment", "Termin"),
    list("teams", "Montageteam"),
  ],
};

const SPECIAL = drafted(
  text("special", "Besonderheiten", "z. B. Dach nur mit Gurt betreten")
);

export const PAPER_KINDS = {
  workInstruction: {
    label: "Arbeitsanweisung",
    description: "Was das Montageteam macht und wo das Material liegt.",
    sections: [
      PROJECT,
      {
        key: "contacts",
        title: "Ansprechpartner",
        fields: [line("contactOffice", "Büro"), line("contactSite", "Vor Ort")],
      },
      {
        key: "work",
        title: "Was gemacht wird",
        fields: [drafted(text("work", "Arbeiten"))],
      },
      {
        key: "material",
        title: "Material und wo es liegt",
        fields: [list("material", "Material")],
      },
      {
        key: "special",
        title: "Besonderheiten",
        fields: [SPECIAL],
        photos: true,
      },
      {
        key: "manuals",
        title: "Montageanleitungen",
        fields: [list("manuals", "Links", "https://…")],
      },
      {
        key: "rest",
        title: "Müll und Restmaterial",
        fields: [text("rest", "Wohin damit?")],
      },
      {
        key: "survey",
        title: "Fotos der Besichtigung",
        fields: [],
        photos: true,
      },
    ],
    closing:
      "Es gelten die örtlichen und technischen Vorschriften und die Montageanleitungen der Hersteller. Ist etwas unklar, bitte vor dem Weiterarbeiten im Büro nachfragen.",
  },
  siteInfo: {
    label: "Baustelleninfo",
    description: "Anlage, Kabelweg und wer welches Material bringt.",
    sections: [
      PROJECT,
      {
        key: "system",
        title: "Anlage",
        fields: [
          line("power", "Leistung"),
          line("modules", "Module"),
          list("strings", "Strings und Dachflächen"),
        ],
        photos: true,
      },
      {
        key: "cable",
        title: "Kabelweg",
        fields: [drafted(text("cable", "Kabelweg"))],
        photos: true,
      },
      {
        key: "handover",
        title: "Schnittstelle",
        fields: [text("handover", "Bis wohin wir montieren")],
      },
      {
        key: "supplies",
        title: "Wer bringt welches Material?",
        fields: [
          list("suppliesOurs", "Bringen wir mit"),
          list("suppliesCustomer", "Stellt der Kunde bei"),
        ],
      },
      { key: "special", title: "Besonderheiten", fields: [SPECIAL] },
    ],
  },
  assemblyOverview: {
    label: "Montageübersicht",
    description: "Das ganze Projekt mit Bildern, im Querformat.",
    landscape: true,
    sections: [
      PROJECT,
      {
        key: "building",
        title: "Objekt",
        fields: [
          line("roofTilt", "Dachneigung"),
          line("covering", "Deckung"),
          line("eavesHeight", "Traufenhöhe"),
          line("roofAccess", "Aufstieg"),
        ],
        photos: true,
      },
      {
        key: "system",
        title: "Anlage",
        fields: [
          line("power", "Leistung"),
          line("modules", "Module"),
          line("stringCount", "Strings"),
          line("optimizers", "Optimierer"),
        ],
      },
      {
        key: "layout",
        title: "Dachbelegung",
        fields: [list("layout", "Dachflächen")],
        photos: true,
      },
      {
        key: "strings",
        title: "Stringplan",
        fields: [list("strings", "Strings")],
        photos: true,
      },
      {
        key: "cable",
        title: "Leitungsweg",
        fields: [drafted(text("cable", "Leitungsweg"))],
        photos: true,
      },
      {
        key: "devices",
        title: "Standorte der Geräte",
        fields: [
          line("inverterPlace", "Wechselrichter"),
          line("storagePlace", "Speicher"),
          line("junctionPlace", "Generatoranschlusskasten (GAK)"),
        ],
        photos: true,
      },
      {
        key: "meter",
        title: "Zähler und Sicherungskasten",
        fields: [text("meter", "Zähler und Sicherungskasten")],
        photos: true,
      },
      {
        key: "material",
        title: "Material und Abholort",
        fields: [list("material", "Material")],
      },
      {
        key: "wishes",
        title: "Was dem Kunden wichtig ist",
        fields: [drafted(text("wishes", "Wünsche"))],
      },
      { key: "special", title: "Besonderheiten", fields: [SPECIAL] },
    ],
  },
  workReport: {
    label: "Arbeitsdokumentation",
    description: "Was gemacht wurde: Aufgaben, Stunden, Material, Fotos.",
    sections: [
      PROJECT,
      {
        key: "summary",
        title: "Zusammenfassung",
        fields: [drafted(text("summary", "Was wurde gemacht?"))],
      },
      {
        key: "done",
        title: "Erledigte Aufgaben",
        fields: [list("done", "Aufgaben")],
        photos: true,
      },
      {
        key: "extra",
        title: "Zusatzleistungen",
        fields: [list("extra", "Zusatzleistungen")],
        photos: true,
      },
      {
        key: "hours",
        title: "Arbeitszeit",
        fields: [list("hours", "Tage und Stunden")],
      },
      {
        key: "installed",
        title: "Verbautes Material",
        fields: [list("installed", "Material")],
      },
      {
        key: "remarks",
        title: "Auffälligkeiten und offene Punkte",
        fields: [drafted(text("remarks", "Auffälligkeiten"))],
      },
      { key: "photos", title: "Fotos", fields: [], photos: true },
    ],
  },
} as const satisfies Record<string, PaperDefinition>;

export type PaperKind = keyof typeof PAPER_KINDS;
export const PAPER_KIND_KEYS = Object.keys(PAPER_KINDS) as PaperKind[];

export const isPaperKind = (value: unknown): value is PaperKind =>
  PAPER_KIND_KEYS.includes(value as PaperKind);

/** About roof, strings and inverter: left out where there is no plant. */
const PLANT_SECTIONS: Partial<Record<PaperKind, readonly string[]>> = {
  siteInfo: ["system"],
  assemblyOverview: ["building", "system", "layout", "strings", "devices"],
};
/** The services stand in front of this section. */
const AFTER_SERVICES: Record<PaperKind, string> = {
  workInstruction: "material",
  siteInfo: "cable",
  assemblyOverview: "cable",
  workReport: "extra",
};

/**
 * The same as in PAPER_KINDS, with the general type, and with the sections of
 * the services the paper is about.
 */
export function paperDefinition(
  kind: PaperKind,
  services?: readonly PaperService[]
): PaperDefinition {
  const definition: PaperDefinition = PAPER_KINDS[kind];
  if (!otherServices(services).length) return definition;
  const hidden = isWithoutPlant(services) ? (PLANT_SECTIONS[kind] ?? []) : [];
  return {
    ...definition,
    sections: definition.sections
      .filter(({ key }) => !hidden.includes(key))
      .flatMap((section) =>
        section.key === AFTER_SERVICES[kind]
          ? [...serviceSections(kind, services), section]
          : [section]
      ),
    closing:
      definition.closing ??
      (kind === "workReport" ? REPORT_CLOSING : undefined),
  };
}

export const paperFields = (
  kind: PaperKind,
  services?: readonly PaperService[]
): PaperField[] =>
  paperDefinition(kind, services).sections.flatMap((section) => [
    ...section.fields,
  ]);

/** Sections photos can be put into. */
export const photoSections = (
  kind: PaperKind,
  services?: readonly PaperService[]
): PaperSection[] =>
  paperDefinition(kind, services).sections.filter((section) => section.photos);

/** Names, addresses and numbers: the program fills them in, not Claude. */
export const CONTACT_FIELDS: readonly string[] = [
  "project",
  "customer",
  "address",
  "teams",
  "contactOffice",
  "contactSite",
];
