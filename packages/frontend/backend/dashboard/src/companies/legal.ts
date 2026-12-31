/**
 * „Rechtliches“: the texts between the operator and the companies on the
 * platform. The operator publishes versions, companies see and accept them.
 * Pure, also for the browser; the database side is legalStore.ts. There is
 * no text in the code: the operator writes them.
 */
import { isDayKey, isObject, readText } from "../platform/inputs";

export const LEGAL_KINDS = {
  terms: {
    name: "AGB",
    title: "Allgemeine Geschäftsbedingungen",
    slug: "agb",
    mustAccept: true,
  },
  processing: {
    name: "Auftragsverarbeitung",
    title: "Vertrag zur Auftragsverarbeitung",
    slug: "auftragsverarbeitung",
    mustAccept: true,
  },
  privacy: {
    name: "Datenschutz",
    title: "Datenschutz im Dashboard",
    slug: "datenschutz",
    mustAccept: false,
  },
  services: {
    name: "Dienste",
    title: "Dienste, die wir einsetzen",
    slug: "dienste",
    mustAccept: false,
  },
} as const satisfies Record<
  string,
  {
    name: string;
    title: string;
    /** End of its address on the website. */
    slug: string;
    /** Companies say yes to it; the others are only there to read. */
    mustAccept: boolean;
  }
>;
export type LegalKind = keyof typeof LEGAL_KINDS;
export const LEGAL_KIND_KEYS = Object.keys(LEGAL_KINDS) as LegalKind[];
export const isLegalKind = (value: unknown): value is LegalKind =>
  typeof value === "string" &&
  Object.prototype.hasOwnProperty.call(LEGAL_KINDS, value);
export const legalKindOf = (slug: string): LegalKind | null =>
  LEGAL_KIND_KEYS.find((kind) => LEGAL_KINDS[kind].slug === slug) ?? null;

/** Address on the website; without `version` the one that counts now. */
export const legalPath = (kind: LegalKind, version?: string): string =>
  `/bedingungen/${LEGAL_KINDS[kind].slug}${version ? `?fassung=${version}` : ""}`;

/** One of the services behind the platform that get to see data. */
export interface UsedService {
  name: string;
  /** What for. */
  purpose: string;
  /** Where the data is. */
  place: string;
}

/** A published version. Never changed afterwards. */
export interface LegalText {
  id: string;
  kind: LegalKind;
  /** „Jänner 2027“ */
  label: string;
  /** Day it counts from. */
  validFrom: string;
  /** What is different, in a sentence. */
  changes: string;
  publishedAt: string;
  text: string;
  pdf: { name: string; size: number } | null;
  services: UsedService[];
}

export const LEGAL_LIMITS = {
  label: 60,
  changes: 600,
  text: 200_000,
  /** With the third that base64 adds, it still fits through Vercel. */
  pdfBytes: 3_000_000,
  services: 60,
  serviceText: 200,
} as const;

export interface LegalInput {
  kind: LegalKind;
  label: string;
  validFrom: string;
  changes: string;
  text: string;
  services: UsedService[];
  pdf: { name: string; base64: string } | null;
}
export type LegalErrors = Partial<
  Record<
    "kind" | "label" | "validFrom" | "changes" | "text" | "services" | "pdf",
    string
  >
>;

/** The checked version, or a German sentence for each field that is wrong. */
export function parseLegalText(
  body: unknown
): { value: LegalInput } | { errors: LegalErrors } {
  const input = isObject(body) ? body : {};
  const errors: LegalErrors = {};
  const { kind } = input;
  if (!isLegalKind(kind)) {
    return { errors: { kind: "Diese Art gibt es nicht." } };
  }
  const label = readText(input.label);
  if (!label) errors.label = "Bitte die Fassung nennen, z. B. „Jänner 2027“.";
  else if (label.length > LEGAL_LIMITS.label) {
    errors.label = `Bitte höchstens ${LEGAL_LIMITS.label} Zeichen.`;
  }
  const { validFrom } = input;
  if (!isDayKey(validFrom)) errors.validFrom = "Bitte einen Tag wählen.";
  const changes = readText(input.changes);
  if (changes.length > LEGAL_LIMITS.changes) {
    errors.changes = `Bitte höchstens ${LEGAL_LIMITS.changes} Zeichen.`;
  }

  const text = readText(input.text);
  if (text.length > LEGAL_LIMITS.text) {
    errors.text = "Der Text ist zu lang. Bitte als PDF hochladen.";
  }
  const pdf = readPdf(input.pdf);
  if (pdf === "wrong") {
    errors.pdf = `Bitte ein PDF mit höchstens ${LEGAL_LIMITS.pdfBytes / 1_000_000} MB nehmen.`;
  }
  const services = (Array.isArray(input.services) ? input.services : [])
    .filter(isObject)
    .map((entry) => ({
      name: readText(entry.name).slice(0, LEGAL_LIMITS.serviceText),
      purpose: readText(entry.purpose).slice(0, LEGAL_LIMITS.serviceText),
      place: readText(entry.place).slice(0, LEGAL_LIMITS.serviceText),
    }))
    .filter(({ name, purpose, place }) => name || purpose || place);
  if (services.some((entry) => !entry.name || !entry.purpose || !entry.place)) {
    errors.services = "Bitte zu jedem Dienst Name, Zweck und Ort eintragen.";
  } else if (services.length > LEGAL_LIMITS.services) {
    errors.services = `Bitte höchstens ${LEGAL_LIMITS.services} Dienste.`;
  }
  if (kind === "services") {
    if (!services.length && !errors.services) {
      errors.services = "Bitte mindestens einen Dienst eintragen.";
    }
  } else if (!text && !pdf) {
    errors.text = "Bitte den Text eintragen oder ein PDF hochladen.";
  }

  if (Object.keys(errors).length || pdf === "wrong") return { errors };
  return {
    value: {
      kind,
      label,
      validFrom: validFrom as string,
      changes,
      text: kind === "services" ? "" : text,
      services: kind === "services" ? services : [],
      pdf: kind === "services" ? null : pdf,
    },
  };
}

function readPdf(value: unknown): LegalInput["pdf"] | "wrong" {
  if (value === null || value === undefined) return null;
  if (!isObject(value) || typeof value.base64 !== "string") return "wrong";
  const { base64 } = value;
  // „JVBERi“ is „%PDF-“.
  return base64.startsWith("JVBERi") &&
    /^[A-Za-z0-9+/]+=*$/.test(base64) &&
    base64.length * 0.75 <= LEGAL_LIMITS.pdfBytes
    ? { name: readText(value.name).slice(-120) || "Dokument.pdf", base64 }
    : "wrong";
}

/** What a company said yes to. */
export interface LegalConsent {
  textId: string;
  at: string;
  /** As the person was called then. */
  by: string;
}

/** A text as a company or a visitor gets it, with where to read it. */
export interface LegalLink {
  id: string;
  kind: LegalKind;
  name: string;
  label: string;
  url: string;
}

/** „AGB (Jänner 2027) und Auftragsverarbeitung (Jänner 2027)“ */
export const legalNames = (
  texts: readonly Pick<LegalLink, "name" | "label">[]
): string => texts.map(({ name, label }) => `${name} (${label})`).join(" und ");

/* Showing a text --------------------------------------------------- */

export type LegalBlock =
  | { type: "heading"; level: 2 | 3; text: string }
  | { type: "paragraph"; text: string }
  | { type: "list"; items: string[] };

/**
 * The parts of a typed text: „# “ and „## “ at the start of a line are
 * headings, „- “ is a list, an empty line starts a new paragraph.
 */
export function legalBlocks(text: string): LegalBlock[] {
  const blocks: LegalBlock[] = [];
  let lines: string[] = [];
  let items: string[] = [];
  const finish = () => {
    if (lines.length) {
      blocks.push({ type: "paragraph", text: lines.join("\n") });
    }
    if (items.length) blocks.push({ type: "list", items });
    lines = [];
    items = [];
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const heading = /^(#{1,4})\s+(.+)$/.exec(line);
    const item = /^[-*•]\s+(.+)$/.exec(line);
    if (!line) finish();
    else if (heading) {
      finish();
      blocks.push({
        type: "heading",
        level: heading[1].length === 1 ? 2 : 3,
        text: heading[2],
      });
    } else if (item) {
      if (lines.length) finish();
      items.push(item[1]);
    } else {
      if (items.length) finish();
      lines.push(line);
    }
  }
  finish();
  return blocks;
}
