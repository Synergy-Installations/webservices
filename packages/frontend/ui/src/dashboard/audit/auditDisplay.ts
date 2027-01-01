/**
 * Texts for the Änderungsprotokoll page (/dashboard/protokoll): turns the
 * entries of GET /api/dashboard/admin/auditLog into German labels.
 */
import { DELETED_ACCOUNT } from "@com.synergy/frontend-backend-dashboard/portal/accountRules";
import { ACCESS_RIGHT_LABELS } from "@com.synergy/frontend-backend-dashboard/access";
import {
  type AuditEntityType,
  PROCESS_ACTOR_ID,
  RULE_ACTOR_ID,
} from "@com.synergy/frontend-backend-dashboard/audit";
import type { FeatureKey } from "@com.synergy/frontend-backend-dashboard/platform/features";
import {
  asWritten,
  type Translate,
} from "@com.synergy/frontend-backend-dashboard/language/translate";

export interface AuditChangeView {
  field: string;
  key?: string;
  before: unknown;
  after: unknown;
}

export interface AuditEntryView {
  _id: string;
  actor: { userId: string; dbUserId: string };
  entityType: string;
  entityId: string;
  submitId: string | null;
  action: string;
  /** Name kept with the entry, e.g. the title of a deleted step. */
  label?: string | null;
  /** Confirmed on a card of the assistant. */
  via?: "assistant";
  changes: AuditChangeView[];
  createdAt: string;
  expiresAt: string | null;
}

export interface AuditPerson {
  firstName: string | null;
  lastName: string | null;
  emailAddress: string | null;
}

/** Names for the ids in the entries, as the list route sends them. */
export interface AuditRefs {
  users: Record<string, AuditPerson>;
  teams: Record<string, { name: string | null }>;
  /**
   * Titles of the steps named as current step; `deleted` for steps that are
   * gone (title from their deletion entry).
   */
  steps?: Record<string, { title: string | null; deleted?: boolean }>;
}

const LABELS: Record<AuditEntityType, string> = {
  submit: "Anfrage",
  step: "Schritt",
  chat: "Chat",
  vault: "Ablage",
  user: "Benutzer",
  settings: "Einstellungen",
  partner: "Partner",
  article: "Artikel",
  offer: "Angebot",
  document: "Unterlage",
  invoice: "Rechnung",
  import: "Import",
  equipment: "Gerät",
  company: "Firma",
  companyAddress: "Adresse der Firma",
  supportAccess: "Zugang für Hilfe",
  menu: "Menü und Startseite",
  customField: "Eigenes Feld",
  role: "Rolle",
  mailText: "Eigener Text",
  automation: "Regel",
  process: "Ablauf",
  plan: "Paket",
  subscription: "Abo",
  questionnaire: "Fragebogen",
  pvConfigurator: "PV-Konfigurator",
  assignment: "Auftrag an Subfirma",
  settlement: "Abrechnung mit Subfirma",
  contact: "Kontakt",
  signature: "Unterschrift",
  payment: "Zahlung",
  dataExport: "Mitgenommene Daten",
  legalText: "Rechtliches",
  news: "Neuigkeit",
};
export const ENTITY_LABELS: Record<string, string> = LABELS;

/** Kinds that only exist with a function. */
const ENTITY_FEATURES: Partial<Record<AuditEntityType, FeatureKey>> = {
  company: "companies",
  companyAddress: "companyAddresses",
  supportAccess: "supportAccess",
  menu: "menuEditor",
  customField: "ownFields",
  role: "ownRoles",
  mailText: "mailTexts",
  automation: "automations",
  process: "processes",
  plan: "subscriptions",
  subscription: "subscriptions",
  questionnaire: "questionnaires",
  pvConfigurator: "ownPvConfigurators",
  assignment: "guestCompanies",
  settlement: "settlements",
  contact: "contacts",
  signature: "signatures",
  payment: "paymentTracking",
  dataExport: "companies",
  legalText: "legalDocuments",
  news: "news",
};

/** What the filter offers: nothing of functions that are switched off. */
export const entityChoices = (
  isOn: (feature: FeatureKey) => boolean
): [value: string, label: string][] =>
  Object.entries(LABELS).filter(([type]) => {
    const feature = ENTITY_FEATURES[type as AuditEntityType];
    return !feature || isOn(feature);
  });

export const FIELD_LABELS: Record<string, string> = {
  status: "Status",
  currentStepId: "Aktueller Schritt",
  visibility: "Sichtbarkeit",
  members: "Mitglieder",
  emailAddress: "E-Mail-Adresse",
  accessRights: "Rechte",
  montageTeamId: "Montageteam",
  setting: "Einstellung",
  value: "Wert",
  release: "Freigabe",
};

/** Changes that bring their own name and values ready to read. */
const NAMED_FIELDS = ["setting", "value", "release"];

/** A value as it stands on the settings page: "ein", "1.000", "12.01.2027". */
function readableValue(value: unknown, t: Translate): string {
  if (typeof value === "boolean") return t(value ? "ein" : "aus");
  if (typeof value === "number") return value.toLocaleString("de-DE");
  if (Array.isArray(value)) {
    return value.length
      ? value.map((entry) => readableValue(entry, t)).join(", ")
      : EMPTY;
  }
  if (typeof value === "string") return value || EMPTY;
  return JSON.stringify(value);
}

/** Same wording as "Mitglieder & Rechte". */
const MEMBER_RIGHT_LABELS: Record<string, string> = {
  read: "Lesen",
  write: "Schreiben",
  // Rights in a step, chat or vault.
  messages: "Schreiben",
  documents: "Dokumente",
  edit: "Bearbeiten",
  assignRights: "Rechte zuteilen",
  "write:chats": "Schreiben (Chats)",
  "write:vaults": "Schreiben (Ablagen)",
};

/** Steps, chats and vaults: the words of their settings. */
const PART_VISIBILITY_LABELS: Record<string, string> = {
  public: "alle im Projekt",
  private: "nur Mitglieder",
};

/** An Anfrage is never public any more: old entries keep their words. */
const SUBMIT_VISIBILITY_LABELS: Record<string, string> = {
  public: "öffentlich",
  private: "privat",
};

const PART_ENTITY_TYPES = ["step", "chat", "vault"];

const EMPTY = "—";

/** "Vorname Nachname", else the e-mail address, else a short id. */
export function personName(
  id: string | null | undefined,
  refs: AuditRefs,
  t: Translate = asWritten
) {
  if (!id) return t("Unbekannt");
  if (id === RULE_ACTOR_ID) return t("Automatische Regel");
  if (id === PROCESS_ACTOR_ID) return t("Automatischer Ablauf");
  const person = refs.users[id];
  const name = [person?.firstName, person?.lastName]
    .filter((part) => part && part.trim())
    .join(" ");
  if (name) return name;
  if (person?.emailAddress) return person.emailAddress;
  if (id.startsWith("auth:")) return t(`Konto ${id.slice(5)}`);
  return `${t(DELETED_ACCOUNT)} (…${id.slice(-6)})`;
}

function labelList(
  values: unknown,
  labels: Record<string, string>,
  t: Translate
) {
  if (!Array.isArray(values)) return EMPTY;
  if (!values.length) return t("keine Rechte");
  return values
    .map((value) => t(labels[String(value)]) ?? String(value))
    .join(", ");
}

/**
 * One value of a change, as text. `entityType` picks the words for the
 * visibility: steps, chats and vaults use those of their settings.
 */
export function formatAuditValue(
  field: string,
  value: unknown,
  refs: AuditRefs,
  entityType?: string,
  t: Translate = asWritten
): string {
  if (value === null || value === undefined) {
    if (field === "members") return t("kein Mitglied");
    if (field === "montageTeamId") return t("kein Team");
    if (field === "status") return t("kein Status");
    if (field === "currentStepId") return t("kein Schritt");
    return EMPTY;
  }
  if (NAMED_FIELDS.includes(field)) return readableValue(value, t);
  switch (field) {
    case "status": {
      const status = value as { code?: string; message?: string };
      if (status.message && status.code && status.message !== status.code) {
        return `${status.message} (${status.code})`;
      }
      return status.message || status.code || EMPTY;
    }
    case "visibility": {
      const labels = PART_ENTITY_TYPES.includes(entityType ?? "")
        ? PART_VISIBILITY_LABELS
        : SUBMIT_VISIBILITY_LABELS;
      return t(labels[String(value)]) ?? String(value);
    }
    case "members":
      return labelList(value, MEMBER_RIGHT_LABELS, t);
    case "accessRights":
      return labelList(value, ACCESS_RIGHT_LABELS, t);
    case "montageTeamId": {
      const id = String(value);
      return refs.teams[id]?.name ?? `Team …${id.slice(-6)}`;
    }
    case "currentStepId": {
      const id = String(value);
      const step = refs.steps?.[id];
      const title = step?.title ?? t(`Schritt …${id.slice(-6)}`);
      return step?.deleted ? t(`${title} (gelöscht)`) : title;
    }
    default:
      return typeof value === "string" ? value : JSON.stringify(value);
  }
}

/** Row of the change table: what changed, value before and after. */
export function describeChange(
  change: AuditChangeView,
  refs: AuditRefs,
  entityType?: string,
  t: Translate = asWritten
) {
  const field =
    (NAMED_FIELDS.includes(change.field) && change.key) ||
    FIELD_LABELS[change.field] ||
    change.field;
  return {
    label:
      change.field === "members" && change.key
        ? t(`Mitglied ${personName(change.key, refs, t)}`)
        : t(field),
    before: formatAuditValue(change.field, change.before, refs, entityType, t),
    after: formatAuditValue(change.field, change.after, refs, entityType, t),
  };
}

const ACTION_VERBS: Record<string, string> = {
  create: "angelegt",
  update: "geändert",
  delete: "gelöscht",
};

/**
 * What happened, e.g. "Anfrage geändert", "Ablage angelegt" or
 * "Schritt „Montage“ gelöscht".
 */
export function describeEntry(
  entry: AuditEntryView,
  refs: AuditRefs,
  t: Translate = asWritten
) {
  const entity =
    t(ENTITY_LABELS[entry.entityType], "Eintrag") ?? entry.entityType;
  const verb = t(ACTION_VERBS[entry.action] ?? "geändert");
  if (entry.entityType === "user") {
    return `${entity} ${personName(entry.entityId, refs, t)} ${verb}`;
  }
  return entry.label
    ? `${entity} „${entry.label}“ ${verb}`
    : `${entity} ${verb}`;
}

/** Who did it: „Anna Muster, über den Assistenten“ */
export const auditAuthor = (
  entry: AuditEntryView,
  refs: AuditRefs,
  t: Translate = asWritten
): string => {
  const name = personName(entry.actor?.dbUserId, refs, t);
  return entry.via === "assistant" ? t(`${name}, über den Assistenten`) : name;
};

const DATE_FORMAT = new Intl.DateTimeFormat("de-AT", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Vienna",
});

export function formatAuditDate(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? EMPTY : DATE_FORMAT.format(date);
}

/**
 * Dashboard link to the Anfrage an entry is about; null for users and for the
 * entry that says it was deleted.
 */
export function auditEntryHref(entry: AuditEntryView): string | null {
  const isGone = entry.entityType === "submit" && entry.action === "delete";
  return entry.submitId && !isGone
    ? `/dashboard/submits/${entry.submitId}`
    : null;
}
