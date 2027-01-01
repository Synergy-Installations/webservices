/**
 * „Abnahmeprotokoll“: customer and company look at the finished work
 * together. What is still missing stands in it with a day and photos, and
 * becomes a task as soon as both signed. Pure.
 */
import type { StoredFile } from "../auth/submitInput";
import { parseOrderPhotos } from "../orders/orderFiles";
import {
  formatDay,
  isDayKey,
  isObject,
  readText,
  todayInVienna,
} from "../platform/inputs";
import type { AcceptanceCheck } from "./serviceSheets";
import type { SignedContent } from "./signatures";

export const ACCEPTANCE_RESULTS = {
  accepted: "Alles in Ordnung, ohne Mängel übernommen",
  withDefects: "Übernommen, die Mängel unten werden behoben",
  refused: "Nicht übernommen",
} as const;
export type AcceptanceResult = keyof typeof ACCEPTANCE_RESULTS;

export interface Defect {
  id: string;
  text: string;
  /** Until when it is done. */
  dueDate: string | null;
  photos: StoredFile[];
}

export interface AcceptanceInput {
  day: string;
  place: string;
  /** Who was there. */
  people: string;
  /** What was looked at. */
  scope: string;
  result: AcceptanceResult | null;
  /** Vorbehalte and everything else worth noting. */
  remarks: string;
  defects: Defect[];
  /**
   * What was looked at together, for each service. Missing in projects for
   * Photovoltaik alone.
   */
  checks?: AcceptanceCheck[];
}

export interface Acceptance extends AcceptanceInput {
  _id: string;
  submitId: string;
  revision: number;
  createdBy: string;
  /** From then on nothing changes any more. */
  signedAt: Date | string | null;
}

export const ACCEPTANCE_LIMITS = {
  place: 200,
  people: 500,
  scope: 2_000,
  remarks: 4_000,
  defects: 50,
  defect: 1_000,
  photos: 10,
  /** Of the whole Protokoll, so that the PDF can still be mailed. */
  allPhotos: 30,
  checks: 100,
  check: 300,
} as const;

const isResult = (value: unknown): value is AcceptanceResult =>
  typeof value === "string" &&
  Object.prototype.hasOwnProperty.call(ACCEPTANCE_RESULTS, value);

/** `id` keeps a Mangel the same from save to save, also for its task. */
const DEFECT_ID = /^[a-z0-9]{6,32}$/i;

const CHECK_ID = /^[a-z0-9-]{1,60}$/;

/** Undefined without any, so that such a Protokoll is as ever. */
function readChecks(sent: unknown): AcceptanceCheck[] | undefined {
  const ids = new Set<string>();
  const checks = (Array.isArray(sent) ? sent : [])
    .filter(isObject)
    .slice(0, ACCEPTANCE_LIMITS.checks)
    .flatMap((entry): AcceptanceCheck[] => {
      const id = readText(entry.id);
      const text = readText(entry.text).slice(0, ACCEPTANCE_LIMITS.check);
      if (!CHECK_ID.test(id) || ids.has(id) || !text) return [];
      ids.add(id);
      return [
        {
          id,
          service: readText(entry.service).slice(0, 60),
          text,
          done: entry.done === true,
        },
      ];
    });
  return checks.length ? checks : undefined;
}

/** The checks under the names of their services, in order. */
export const checksByService = (
  checks: readonly AcceptanceCheck[] = []
): { service: string; checks: AcceptanceCheck[] }[] =>
  Array.from(new Set(checks.map(({ service }) => service))).map((service) => ({
    service,
    checks: checks.filter((check) => check.service === service),
  }));

/** What is typed so far; it may still be incomplete. Errors by field. */
export function parseAcceptance(
  body: unknown,
  submitId: string
): { value: AcceptanceInput } | { errors: Record<string, string> } {
  const input = isObject(body) ? body : {};
  const errors: Record<string, string> = {};
  const text = (key: "place" | "people" | "scope" | "remarks"): string => {
    const value = readText(input[key]);
    if (value.length > ACCEPTANCE_LIMITS[key]) {
      errors[key] = `Bitte höchstens ${ACCEPTANCE_LIMITS[key]} Zeichen.`;
    }
    return value;
  };
  if (!isDayKey(input.day)) errors.day = "Bitte einen Tag wählen.";
  else if (input.day > todayInVienna()) {
    errors.day = "Der Tag liegt in der Zukunft.";
  }
  const entries = Array.isArray(input.defects) ? input.defects : [];
  if (entries.length > ACCEPTANCE_LIMITS.defects) {
    errors.defects = `Bitte höchstens ${ACCEPTANCE_LIMITS.defects} Mängel.`;
  }
  const defects = entries.flatMap((entry, index): Defect[] => {
    if (!isObject(entry)) return [];
    const id = readText(entry.id);
    const defect = {
      id: DEFECT_ID.test(id) ? id : `m${String(index).padStart(5, "0")}`,
      text: readText(entry.text),
      dueDate: isDayKey(entry.dueDate) ? entry.dueDate : null,
      photos: parseOrderPhotos(
        entry.photos,
        submitId,
        ACCEPTANCE_LIMITS.photos
      ),
    };
    // An empty row is no Mangel.
    if (!defect.text && !defect.photos.length) return [];
    if (!defect.text) {
      errors[`defects.${defect.id}`] = "Bitte schreiben, was nicht passt.";
    } else if (defect.text.length > ACCEPTANCE_LIMITS.defect) {
      errors[`defects.${defect.id}`] =
        `Bitte höchstens ${ACCEPTANCE_LIMITS.defect} Zeichen.`;
    }
    return [defect];
  });
  if (new Set(defects.map(({ id }) => id)).size !== defects.length) {
    errors.defects = "Bitte die Seite neu laden und noch einmal versuchen.";
  }
  if (
    defects.reduce((sum, { photos }) => sum + photos.length, 0) >
    ACCEPTANCE_LIMITS.allPhotos
  ) {
    errors.defects = `Bitte höchstens ${ACCEPTANCE_LIMITS.allPhotos} Fotos im ganzen Protokoll.`;
  }
  const checks = readChecks(input.checks);
  const value: AcceptanceInput = {
    day: String(input.day),
    place: text("place"),
    people: text("people"),
    scope: text("scope"),
    result: isResult(input.result) ? input.result : null,
    remarks: text("remarks"),
    defects,
    ...(checks ? { checks } : {}),
  };
  return Object.keys(errors).length ? { errors } : { value };
}

/** What is still missing before anybody can sign; by field. */
export function signingProblems(
  acceptance: AcceptanceInput
): Record<string, string> {
  const problems: Record<string, string> = {};
  if (!acceptance.scope) {
    problems.scope = "Bitte eintragen, was übernommen wird.";
  }
  if (!acceptance.result) {
    problems.result = "Bitte auswählen, wie es ausgegangen ist.";
  } else if (acceptance.result === "accepted" && acceptance.defects.length) {
    problems.result =
      "Es sind Mängel eingetragen. Bitte „mit Mängeln“ wählen oder die Mängel entfernen.";
  } else if (
    acceptance.result === "withDefects" &&
    !acceptance.defects.length &&
    !acceptance.remarks
  ) {
    problems.result = "Bitte die Mängel eintragen.";
  }
  return problems;
}

/** The Protokoll as it is signed. */
export function acceptanceContent(
  acceptance: AcceptanceInput,
  about: { project: string; customer: string },
  statement: string
): SignedContent {
  const facts = [
    ["Projekt", about.project],
    ["Kunde", about.customer],
    ["Tag", formatDay(acceptance.day)],
    ["Montageort", acceptance.place],
    ["Anwesend", acceptance.people],
  ] as const;
  return {
    title: `Abnahmeprotokoll vom ${formatDay(acceptance.day)}`,
    facts: facts.filter(([, value]) => value),
    parts: [
      { title: "Was übernommen wird", text: acceptance.scope, photos: [] },
      ...checksByService(acceptance.checks).map(({ service, checks }) => ({
        title: `${service}: gemeinsam angesehen`,
        text: checks
          .map(({ text, done }) => `${done ? "Ja" : "Nein"}: ${text}`)
          .join("\n"),
        photos: [],
      })),
      {
        title: "Ergebnis",
        text: acceptance.result ? ACCEPTANCE_RESULTS[acceptance.result] : "",
        photos: [],
      },
      { title: "Anmerkungen", text: acceptance.remarks, photos: [] },
      ...acceptance.defects.map(({ text, dueDate, photos }, index) => ({
        title: `Mangel ${index + 1}${
          dueDate ? `, zu beheben bis ${formatDay(dueDate)}` : ""
        }`,
        text,
        photos: photos.map(({ name, filePath }) => ({ name, filePath })),
      })),
    ].filter(({ text }) => text),
    statement,
  };
}
