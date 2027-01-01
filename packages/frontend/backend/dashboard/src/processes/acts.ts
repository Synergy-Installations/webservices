/**
 * What the assistant wants to do in an „Ablauf“, one thing at a time, with
 * everything that is needed to do it: done at once if it may, else a card
 * for the office. Pure. Done in performAct.ts.
 */
import type { FieldValue } from "../builder/customFields";
import { RULE_LIMITS } from "../builder/rules";
import { asWritten, type Translate } from "../language/translate";
import { isObject, readText } from "../platform/inputs";
import { REQUEST_LIMITS, type RequestKind } from "../requests/request";
import { PROCESS_LIMITS } from "./blocks";
import type { ActKind } from "./rights";

export type Act =
  | {
      kind: "task";
      title: string;
      note: string;
      /** "": nobody in particular. */
      personId: string;
      /** 0: no deadline. */
      days: number;
    }
  /** By the keys of requests/suggestions.ts. */
  | { kind: "missing"; keys: string[]; titles: string[]; days: number }
  | {
      kind: "field";
      fieldId: string;
      label: string;
      value: FieldValue;
      shown: string;
    }
  | {
      kind: "files";
      moves: {
        assetId: string;
        name: string;
        vaultId: string;
        folder: string;
      }[];
    }
  /** One of the prepared ones, as it was written. */
  | {
      kind: "message";
      messageId: string;
      to: "customer" | "crew";
      subject: string;
      body: string;
    }
  | { kind: "summary"; text: string }
  | {
      kind: "ask";
      to: "customer" | "crew";
      what: RequestKind;
      title: string;
      hint: string;
      days: number;
    }
  /** To the customer, in the words of Claude. */
  | { kind: "write"; subject: string; body: string }
  | { kind: "nextStep" }
  | { kind: "offerDraft" };

// Every kind has a right or none (rights.ts), and nothing else is a kind.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
export const ACTS_ARE_JUDGED: Same<Act["kind"], ActKind> = true;

const plain = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();

/** The same thing has the same key: it is done and proposed once. */
export function actKey(act: Act): string {
  switch (act.kind) {
    case "task":
    case "ask":
      return `${act.kind}:${plain(act.title)}`;
    case "missing":
      return `missing:${[...act.keys].sort().join("|")}`;
    case "field":
      return `field:${act.fieldId}`;
    case "files":
      return `files:${act.moves
        .map(({ assetId }) => assetId)
        .sort()
        .join("|")}`;
    case "message":
      return `message:${act.messageId}`;
    case "write":
      return `write:${plain(act.subject)}`;
    default:
      return act.kind;
  }
}

/** „Vom Kunden anfordern: Foto vom Zählerkasten“ */
export function actWords(act: Act, t: Translate = asWritten): string {
  switch (act.kind) {
    case "task":
      return t(`Aufgabe anlegen: „${act.title}“`);
    case "missing":
      return t(`Fehlendes anfordern: ${act.titles.join(", ")}`);
    case "field":
      return t(`„${act.label}“ ausfüllen: ${act.shown}`);
    case "files": {
      const [first, ...others] = act.moves;
      if (!first) return t("Dateien einsortieren");
      return others.length
        ? t(`${act.moves.length} Dateien einsortieren`)
        : t(`„${first.name}“ in den Ordner „${first.folder}“ legen`);
    }
    case "message":
      return t(
        act.to === "customer"
          ? `Nachricht an den Kunden senden: „${act.subject}“`
          : `Nachricht an das Montageteam senden: „${act.subject}“`
      );
    case "summary":
      return t("Zusammenfassung schreiben");
    case "ask":
      return t(
        act.to === "customer"
          ? `Vom Kunden anfordern: ${act.title}`
          : `Vom Montageteam anfordern: ${act.title}`
      );
    case "write":
      return t(`E-Mail an den Kunden senden: „${act.subject}“`);
    case "nextStep":
      return t("Das Projekt einen Schritt weiter setzen");
    case "offerDraft":
      return t("Entwurf für das Angebot anlegen");
  }
}

export interface ActLine {
  label: string;
  value: string;
  /** Name in the body of the click, if it can be changed before. */
  field?: "title" | "hint" | "note" | "subject" | "body";
  isLong?: boolean;
  max?: number;
}

/** What stands on the card below the sentence. */
export function actLines(act: Act, t: Translate = asWritten): ActLine[] {
  switch (act.kind) {
    case "task":
      return [
        {
          label: t("Aufgabe"),
          value: act.title,
          field: "title",
          max: PROCESS_LIMITS.text,
        },
        {
          label: t("Notiz"),
          value: act.note,
          field: "note",
          isLong: true,
          max: PROCESS_LIMITS.note,
        },
      ];
    case "missing":
      return [{ label: t("Was"), value: act.titles.join("\n") }];
    case "field":
      return [{ label: act.label, value: act.shown }];
    case "files":
      return act.moves.map(({ name, folder }) => ({
        label: name,
        value: folder,
      }));
    case "message":
      return [
        { label: t("Betreff"), value: act.subject },
        { label: t("Text"), value: act.body, isLong: true },
      ];
    case "summary":
      return [{ label: t("Text"), value: act.text, isLong: true }];
    case "ask":
      return [
        {
          label: t("Was"),
          value: act.title,
          field: "title",
          max: REQUEST_LIMITS.title,
        },
        {
          label: t("Hinweis"),
          value: act.hint,
          field: "hint",
          isLong: true,
          max: REQUEST_LIMITS.hint,
        },
      ];
    case "write":
      return [
        {
          label: t("Betreff"),
          value: act.subject,
          field: "subject",
          max: RULE_LIMITS.subject,
        },
        {
          label: t("Text"),
          value: act.body,
          field: "body",
          isLong: true,
          max: RULE_LIMITS.body,
        },
      ];
    default:
      return [];
  }
}

/**
 * What the person has changed on the card. Only the words: who gets it and
 * what it does stay as they were. A sentence if something is missing.
 */
export function editedAct(
  act: Act,
  body: unknown
): { act: Act } | { error: string } {
  const input = isObject(body) ? body : {};
  const next = { ...act } as Record<string, unknown>;
  for (const { field, max = 0, isLong, label } of actLines(act)) {
    if (!field || typeof input[field] !== "string") continue;
    const text = isLong
      ? input[field].replace(/\r\n?/g, "\n").trim()
      : readText(input[field]).replace(/\s+/g, " ");
    if (text.length > max) {
      return { error: `${label}: Bitte höchstens ${max} Zeichen.` };
    }
    if (!text && !["note", "hint"].includes(field)) {
      return { error: `Bitte etwas eintragen: ${label}` };
    }
    next[field] = text;
  }
  return { act: next as unknown as Act };
}
