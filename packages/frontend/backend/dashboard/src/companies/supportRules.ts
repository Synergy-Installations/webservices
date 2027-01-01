/**
 * „Zugang für Hilfe“: a company lets the operator into its area for a few
 * days. Pure, also for the browser. Nothing ends it in the background: it
 * counts only as long as `until` is ahead, whenever somebody asks.
 */
import { isObject } from "../platform/inputs";

export const SUPPORT_LEVELS = {
  read: {
    label: "Nur ansehen",
    help: "SYNERGIE sieht alles, was Sie sehen, kann aber nichts ändern.",
  },
  write: {
    label: "Auch ändern",
    help: "SYNERGIE kann auch etwas ändern. Personen, Adressen und diesen Zugang ändern weiterhin nur Sie.",
  },
} as const;
export type SupportLevel = keyof typeof SUPPORT_LEVELS;

export const SUPPORT_DAYS = [1, 3, 7] as const;
export type SupportDays = (typeof SUPPORT_DAYS)[number];

export interface SupportGrant {
  level: SupportLevel;
  /** ISO; from then on it is over. */
  until: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** What was chosen, or a German sentence. Without a level: only looking. */
export function parseSupportGrant(
  body: unknown,
  now: Date
): { value: { level: SupportLevel; until: Date } } | { error: string } {
  const input = isObject(body) ? body : {};
  const days = SUPPORT_DAYS.find((entry) => entry === Number(input.days));
  if (!days) return { error: "Bitte 1, 3 oder 7 Tage wählen." };
  const level = input.level ?? "read";
  if (level !== "read" && level !== "write") {
    return { error: "Bitte „nur ansehen“ oder „auch ändern“ wählen." };
  }
  return { value: { level, until: new Date(now.getTime() + days * DAY_MS) } };
}

export const isRunning = (
  access: { until: Date | string; endedAt?: Date | string | null } | null,
  now: Date
): boolean =>
  !!access &&
  !access.endedAt &&
  new Date(access.until).getTime() > now.getTime();

/** „02.01.2027, 14:05“ in Austria. */
export const formatUntil = (until: Date | string): string =>
  new Date(until).toLocaleString("de-AT", {
    timeZone: "Europe/Vienna",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

export const SUPPORT_REFUSALS = {
  SUPPORT_READ_ONLY:
    "Sie sind hier als Hilfe und dürfen nur ansehen. Die Firma kann Ihnen das Ändern erlauben.",
  SUPPORT_NOT_ALLOWED:
    "Das macht die Firma selbst. Als Hilfe können Sie es nicht ändern.",
} as const;

/**
 * How often the same visit is written into the protocol of the company: once
 * for each area and project, again after this time. Changes always are.
 */
export const VISIT_PAUSE_MS = 30 * 60 * 1000;

/** Areas of the dashboard by the first part of their address in the API. */
const AREAS: Record<string, string> = {
  "access-requests": "Zugriffsanfragen",
  admin: "Personen und Änderungsprotokoll",
  articles: "Artikel und Preise",
  "calculation-values": "Kalkulationswerte",
  "contact-files": "Dateien aus dem Kontaktformular",
  contacts: "Kontakte",
  evaluation: "Auswertung",
  "file-log": "Zugriffe auf Dateien",
  funding: "Förderungen",
  imports: "Importieren",
  invoices: "Rechnungen",
  messages: "Nachrichten",
  montage: "Montagekalender",
  notifications: "Mitteilungen",
  offers: "Angebote",
  partners: "Partner",
  "pv-preise": "Preise im PV-Konfigurator",
  search: "Suche",
  settings: "Einstellungen",
  "step-templates": "Vorlagen",
  "step-texts": "Vorlagen",
  steps: "Schritte",
  submits: "Projekte",
  tasks: "Aufgaben",
  today: "Heute",
  users: "Personen",
  "weekly-check": "Prüfliste",
};

/**
 * What a request of the helper is about, for the protocol: „Einstellungen“.
 * `key` is the same for the same area.
 */
export function visitedArea(path: string): { key: string; name: string } {
  const key =
    /\/api\/dashboard\/([a-z-]+)/.exec(path)?.[1].slice(0, 40) ?? "other";
  return {
    key,
    name: Object.prototype.hasOwnProperty.call(AREAS, key)
      ? AREAS[key]
      : `Bereich „${key}“`,
  };
}
