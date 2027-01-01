/**
 * What the papers for the site and the Abnahmeprotokoll hold for services
 * other than Photovoltaik: fields and checklists, by the delivered service.
 * Pure.
 *
 * A start for everybody, to be changed on each paper. What the company itself
 * asks of the Montageteam („Leistungen“ → Anforderungen) stands below it. No
 * list here claims to meet a Norm or to replace a prescribed Prüfprotokoll.
 */
import type { SubmitService } from "../services/ofProject";
import type { ShippedKey } from "../services/shipped";
import type { PaperField, PaperKind, PaperSection } from "./paperKinds";

/** A service as a paper keeps it. */
export interface PaperService extends SubmitService {
  /** The delivered one it was made from; "" = none. */
  origin: string;
}

interface Sheet {
  /** Known before the work begins. */
  site: readonly PaperField[];
  /** For the team, while it works. */
  checks: readonly string[];
  /** Written down when it is finished. */
  result: readonly PaperField[];
  /** What customer and company look at together. */
  acceptance: readonly string[];
}

const line = (
  key: string,
  label: string,
  placeholder?: string
): PaperField => ({ key, label, kind: "line", placeholder });
const text = (
  key: string,
  label: string,
  placeholder?: string
): PaperField => ({ key, label, kind: "text", placeholder });
const list = (key: string, label: string): PaperField => ({
  key,
  label,
  kind: "list",
});

const DEVICE = line("device", "Gerät", "Hersteller und Type");
const PLACE = line("place", "Aufstellort");
const FUSE = line("fuse", "Absicherung und Anschluss");
const SERIAL = line("serial", "Seriennummer");
const SETTINGS = text("settings", "Einstellungen");

const INSTRUCTED = "Bedienung erklärt";
const MANUALS = "Anleitungen übergeben";

const SHEETS: Record<Exclude<ShippedKey, "pv">, Sheet> = {
  speicher: {
    site: [
      DEVICE,
      PLACE,
      FUSE,
      line("backup", "Notstrom", "z. B. nur Kühlschrank und Licht"),
    ],
    checks: [
      "Aufstellort mit der Anleitung des Herstellers verglichen",
      "Abstände und Befestigung geprüft",
      "Anschluss an Wechselrichter und Zählerkasten geprüft",
      "Notstrom getestet, falls vorgesehen",
      "Speicher in Betrieb genommen und eingestellt",
      "Beschriftung angebracht",
    ],
    result: [SERIAL, SETTINGS],
    acceptance: [
      "Speicher steht am vereinbarten Platz",
      "Laden und Entladen in der App gezeigt",
      INSTRUCTED,
      MANUALS,
    ],
  },
  waermepumpe: {
    site: [
      DEVICE,
      line("outdoor", "Aufstellort außen"),
      line("indoor", "Aufstellort innen"),
      line("heating", "Heizung", "z. B. Fußbodenheizung, 35 °C Vorlauf"),
      FUSE,
      line("access", "Zugang und Transport", "z. B. Kran nötig"),
    ],
    checks: [
      "Fundament oder Konsole eben und fest",
      "Abstände mit der Anleitung des Herstellers verglichen",
      "Heizungsanlage gespült, gefüllt und entlüftet",
      "Leitungen gedämmt",
      "Ablauf für Kondenswasser frei",
      "Elektrischer Anschluss geprüft",
      "Wärmepumpe in Betrieb genommen und eingestellt",
      "Alle Heizkreise werden warm",
    ],
    result: [
      SERIAL,
      line("pressure", "Druck der Heizungsanlage"),
      line("flow", "Vorlauftemperatur"),
      SETTINGS,
    ],
    acceptance: [
      "Wärmepumpe steht am vereinbarten Platz",
      "Heizung und Warmwasser funktionieren",
      "Geräusch im Betrieb gemeinsam angehört",
      INSTRUCTED,
      MANUALS,
    ],
  },
  wallbox: {
    site: [
      DEVICE,
      PLACE,
      FUSE,
      line("charging", "Ladeleistung", "z. B. 11 kW"),
      line("control", "Steuerung", "z. B. Überschussladen mit der PV-Anlage"),
    ],
    checks: [
      "Zuleitung und Absicherung geprüft",
      "Wallbox fest montiert, Höhe passt",
      "Ladeleistung eingestellt",
      "Ladung mit Fahrzeug oder Prüfgerät getestet",
      "Verbindung zum Internet hergestellt, falls gewünscht",
      "Beschriftung angebracht",
    ],
    result: [SERIAL, SETTINGS],
    acceptance: [
      "Wallbox hängt am vereinbarten Platz",
      "Laden gezeigt",
      INSTRUCTED,
      MANUALS,
    ],
  },
  klima: {
    site: [
      DEVICE,
      list("indoor", "Standorte der Innengeräte"),
      line("outdoor", "Standort des Außengeräts"),
      line("drain", "Ablauf für Kondenswasser"),
      FUSE,
    ],
    checks: [
      "Innengeräte und Außengerät fest montiert",
      "Durchbrüche abgedichtet",
      "Arbeiten am Kältekreis nur mit der nötigen Berechtigung",
      "Leitungen auf Dichtheit geprüft",
      "Kondenswasser läuft ab",
      "Elektrischer Anschluss geprüft",
      "Kühlen und Heizen an jedem Innengerät getestet",
    ],
    result: [
      list("serial", "Seriennummern"),
      line("refrigerant", "Kältemittel und Menge"),
      SETTINGS,
    ],
    acceptance: [
      "Geräte hängen an den vereinbarten Plätzen",
      "Kühlen und Heizen an jedem Innengerät gezeigt",
      "Geräusch im Betrieb gemeinsam angehört",
      INSTRUCTED,
      MANUALS,
    ],
  },
  elektro: {
    site: [line("distribution", "Verteiler und Absicherung")],
    checks: [
      "Stromkreis abgeschaltet und gegen Einschalten gesichert",
      "Alle Anschlüsse nachgezogen und geprüft",
      "Messungen gemacht und aufgeschrieben",
      "Beschriftung im Verteiler ergänzt",
      "Alles eingeschaltet und getestet",
    ],
    result: [text("measured", "Messwerte")],
    acceptance: ["Alles Vereinbarte ist da und funktioniert", INSTRUCTED],
  },
};

/** For a service the company made itself. */
const OWN_SHEET: Sheet = {
  site: [DEVICE, PLACE],
  checks: [],
  result: [SERIAL, SETTINGS],
  acceptance: ["Alles Vereinbarte ist da und funktioniert", INSTRUCTED],
};

const sheetOf = ({ key, origin }: PaperService): Sheet => {
  const known = origin || key;
  return Object.prototype.hasOwnProperty.call(SHEETS, known)
    ? SHEETS[known as keyof typeof SHEETS]
    : OWN_SHEET;
};

export const isPlantService = ({ key, origin }: PaperService): boolean =>
  (origin || key) === "pv";

/** The ones with fields of their own; [] for Photovoltaik alone. */
export const otherServices = (
  services: readonly PaperService[] = []
): PaperService[] => services.filter((service) => !isPlantService(service));

/** Everything about roof, strings and kWp would stay empty. */
export const isWithoutPlant = (
  services: readonly PaperService[] = []
): boolean => services.length > 0 && !services.some(isPlantService);

/** What the keys of these fields begin with; no dot, for the database. */
export const SHEET_FIELDS = "s-";
export const sheetField = (serviceKey: string, field: string): string =>
  `${SHEET_FIELDS}${serviceKey}-${field}`;

const SIZE = line("size", "Umfang");
const CHECKS: PaperField = { ...list("checks", "Checkliste"), isStart: true };
const PROOF = list("proof", "Fotos und Angaben, die gebraucht werden");
const FINISHED = list("checks", "Geprüft und erledigt");

const FIELDS: Record<PaperKind, (sheet: Sheet) => readonly PaperField[]> = {
  workInstruction: () => [CHECKS, PROOF],
  siteInfo: ({ site }) => [SIZE, ...site],
  assemblyOverview: ({ site }) => [SIZE, ...site],
  workReport: ({ result }) => [FINISHED, ...result],
};

/** One section for each service of this paper. */
export const serviceSections = (
  kind: PaperKind,
  services: readonly PaperService[] = []
): PaperSection[] =>
  otherServices(services).map((service) => ({
    key: sheetField(service.key, "sheet"),
    title: service.name,
    fields: FIELDS[kind](sheetOf(service)).map((field) => ({
      ...field,
      key: sheetField(service.key, field.key),
    })),
    photos: true,
  }));

/** What a project knows about one of its services. */
export interface ServiceFacts extends PaperService {
  /** „Innengeräte: 3 Stück“ */
  size: string;
  /** „Foto: Zählerkasten“, what the company wants from the Montageteam. */
  proof: string[];
}

/** The values the program fills in. */
export const serviceValues = (
  works: readonly ServiceFacts[] = []
): Record<string, string> =>
  Object.fromEntries(
    otherServices(works).flatMap((service) => {
      const { size, proof } = works.find(({ key }) => key === service.key)!;
      return [
        ["size", size],
        ["checks", sheetOf(service).checks.join("\n")],
        ["proof", proof.join("\n")],
      ].map(([field, value]) => [sheetField(service.key, field), value]);
    })
  );

/** What stands at the end of an Arbeitsdokumentation for such services. */
export const REPORT_CLOSING =
  "Die Angaben stammen vom Montageteam. Vorgeschriebene Prüfprotokolle und Befunde ersetzt diese Unterlage nicht.";

// --- Abnahmeprotokoll ----------------------------------------------------

/** Something looked at together. */
export interface AcceptanceCheck {
  id: string;
  /** Name of the service, as it was then. */
  service: string;
  text: string;
  done: boolean;
}

/** What a new Abnahmeprotokoll begins with; [] for Photovoltaik alone. */
export const acceptanceChecks = (
  services: readonly PaperService[]
): AcceptanceCheck[] =>
  otherServices(services).flatMap((service) =>
    sheetOf(service).acceptance.map((words, index) => ({
      id: `${service.key}-${index + 1}`,
      service: service.name,
      text: words,
      done: false,
    }))
  );
