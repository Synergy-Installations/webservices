/**
 * What a question of an own questionnaire means for the rest of the platform.
 * Calendar, offers, Vorlagen and filters know the answers of the website by
 * the uid of their form; a question that is assigned to one of these is
 * stored under the same uid, so all of them go on working. Pure.
 */
import { ROOF_TYPES } from "../scheduling/duration";
import {
  COMPONENT_KEYS,
  COMPONENT_OPTIONS,
  type ComponentKey,
  EXTRA_WORK_ALIASES,
  HANDOVER_LEVELS,
  HANDOVER_OPTIONS,
  type HandoverKey,
} from "../templates/scope";
import type { QuestionKind } from "./kinds";

export interface Meaning {
  key: string;
  label: string;
  /** Title the Vorlagen know it by; missing: the label. */
  title?: string;
}

interface CoreFieldDefinition {
  label: string;
  /** What it is good for. */
  help: string;
  kinds: readonly QuestionKind[];
  /** Uid of the form in the questionnaire of the website. */
  uid: string;
  /** The unit the number is in; the question has to ask for the same. */
  unit?: string;
  /** What an option can stand for. */
  meanings?: readonly Meaning[];
}

const CHOICES = ["choice", "multiple", "cards"] as const;

/** Keys of options on the website; some names are historical. */
const COMPONENT_UIDS: Partial<Record<ComponentKey, string>> = {
  uess: "ueberspannungsschutz",
  kabelweg: "kabelweg-potenzialausgleich",
};
const HANDOVER_UIDS: Partial<Record<HandoverKey, string>> = {
  paneele: "photovoltaic",
  uess: "kabelweg",
  kabelweg: "dachmontage-kabelweg",
  wechselrichter: "wärmepumpe",
  ac: "ac-installation",
};

export const CORE_FIELDS = {
  name: {
    label: "Name des Kunden",
    help: "Steht in der Liste und auf Angeboten.",
    kinds: ["text"],
    uid: "submit-form-name",
  },
  phone: {
    label: "Telefon",
    help: "Für den Knopf „Anrufen“.",
    kinds: ["text"],
    uid: "submit-form-telephone",
  },
  address: {
    label: "Adresse der Baustelle",
    help: "Für Karte, Kalender und Angebot.",
    kinds: ["address", "text"],
    uid: "submit-form-textarea-address",
  },
  message: {
    label: "Nachricht",
    help: "Der freie Text des Kunden.",
    kinds: ["text"],
    uid: "submit-form-textarea",
  },
  kwp: {
    label: "Leistung der Anlage",
    help: "Der Kalender rechnet damit die Dauer, das Angebot den Preis.",
    kinds: ["number"],
    uid: "interested-products-range-2",
    unit: "kWp",
  },
  moduleCount: {
    label: "Anzahl Paneele",
    help: "Für das Angebot.",
    kinds: ["number"],
    uid: "interested-products-paneele-count",
  },
  modulePower: {
    label: "Leistung je Paneel",
    help: "Für das Angebot.",
    kinds: ["number"],
    uid: "interested-products-paneele-power",
    unit: "W",
  },
  tilt: {
    label: "Dachneigung",
    help: "Für die Dauer der Montage.",
    kinds: ["number"],
    uid: "interested-products-range-dachneigung",
    unit: "°",
  },
  height: {
    label: "Höhe des Gebäudes",
    help: "Für die Dauer der Montage.",
    kinds: ["number"],
    uid: "interested-products-range-height",
    unit: "m",
  },
  roof: {
    label: "Dach oder Untergrund",
    help: "Für Dauer, Material und Schritte.",
    kinds: CHOICES,
    uid: "interested-products-dachtyp",
    meanings: ROOF_TYPES.map(({ type, label }) => ({ key: type, label })),
  },
  components: {
    label: "Gewünschte Komponenten",
    help: "Für die Schritte und das passende Montageteam.",
    kinds: CHOICES,
    uid: "interested-products-komponenten-cards",
    meanings: COMPONENT_KEYS.map((key) => ({
      key: COMPONENT_UIDS[key] ?? key,
      label: COMPONENT_OPTIONS[key].label,
      title: COMPONENT_OPTIONS[key].aliases[0],
    })),
  },
  handover: {
    label: "Bis wohin gearbeitet wird",
    help: "Für die Schritte: Montage, Verkabelung, Anschluss …",
    kinds: CHOICES,
    uid: "interested-products-schnittstelle",
    meanings: [
      ...HANDOVER_LEVELS.map((key) => ({
        key: HANDOVER_UIDS[key] ?? key,
        label: HANDOVER_OPTIONS[key].label,
        title: HANDOVER_OPTIONS[key].aliases[0],
      })),
      {
        key: "zusatzarbeiten",
        label: "Zusatzarbeiten",
        title: EXTRA_WORK_ALIASES[0],
      },
    ],
  },
} as const satisfies Record<string, CoreFieldDefinition>;
export type CoreField = keyof typeof CORE_FIELDS;

export const CORE_FIELD_KEYS = Object.keys(CORE_FIELDS) as CoreField[];

export const coreField = (key: CoreField): CoreFieldDefinition =>
  CORE_FIELDS[key];

/** What a question of this kind can be assigned to. */
export const coreFieldsFor = (kind: QuestionKind): CoreField[] =>
  CORE_FIELD_KEYS.filter((key) => coreField(key).kinds.includes(kind));

export const isCoreFieldOf = (
  value: unknown,
  kind: QuestionKind
): value is CoreField =>
  CORE_FIELD_KEYS.includes(value as CoreField) &&
  coreField(value as CoreField).kinds.includes(kind);

export const meaningsOf = (key: CoreField | ""): readonly Meaning[] =>
  (key && coreField(key).meanings) || [];

/** The title everybody knows this option by, "" without a meaning. */
export function knownTitle(key: CoreField | "", means: string): string {
  const meaning = meaningsOf(key).find((entry) => entry.key === means);
  return meaning ? (meaning.title ?? meaning.label) : "";
}
