/**
 * Änderungsprotokoll — pure helpers, no database.
 *
 * Who changed what and when, with the value before and after, for the
 * fields that decide who sees and does what: the status of an Anfrage,
 * visibility and members of Anfragen, steps, chats and vaults (Freigaben),
 * and a user's rights and Montageteam (roles follow from both, see
 * `deriveAccess`). The model is `db/models/auditLog.ts`, the route helpers
 * live in apps/frontend …/api/dashboard/_audit.ts.
 *
 * Settings, partners, prices, offers, documents, invoices and equipment name
 * their changes themselves ("setting", "value", "release", see
 * `NamedAuditField`): no new field is needed here for them.
 */

import { normalizeAccessRights } from "./access";
import { toObjectIdString } from "./submitInput";

export const AUDIT_ENTITY_TYPES = [
  "submit",
  "step",
  "chat",
  "vault",
  "user",
  "settings",
  "partner",
  "article",
  "offer",
  "document",
  "invoice",
  "equipment",
  "company",
  "companyAddress",
  "supportAccess",
  "menu",
  "customField",
  "role",
  "mailText",
  "automation",
  "process",
  "plan",
  "subscription",
  "questionnaire",
  "pvConfigurator",
  "assignment",
  "settlement",
  "contact",
  "signature",
  "payment",
  "dataExport",
  "legalText",
  "news",
  "import",
] as const;
export type AuditEntityType = (typeof AUDIT_ENTITY_TYPES)[number];

/**
 * Who did it if no person did: a rule of the company („Regeln“). Looks like
 * the id of a user, because every entry has one; no user has it.
 */
export const RULE_ACTOR_ID = "0000000000000000000000aa";
/** The same for the „Abläufe“ of the company. */
export const PROCESS_ACTOR_ID = "0000000000000000000000ab";
export const isAutomatic = (dbUserId: unknown): boolean =>
  [RULE_ACTOR_ID, PROCESS_ACTOR_ID].includes(String(dbUserId));

/**
 * "create" = the entity was new; its starting values count as changes.
 * "delete" = the entity was removed; its last values go to null (see
 * `deletionChanges`) and the entry keeps its name as `label`.
 */
export const AUDIT_ACTIONS = ["create", "update", "delete"] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const AUDIT_FIELDS = [
  "status",
  "currentStepId",
  "visibility",
  "members",
  "emailAddress",
  "accessRights",
  "montageTeamId",
  "setting",
  "value",
  "release",
] as const;
export type AuditField = (typeof AUDIT_FIELDS)[number];

/**
 * Fields whose `key` is the German name to show ("Einkaufspreis",
 * "Puffertage") and whose values are ready to read: text, number, yes/no or
 * a list of them.
 * - "setting": a value of the settings page;
 * - "release": the state of something that leaves the house (see
 *   platform/release.ts); such entries are kept whatever the retention;
 * - "value": anything else worth logging.
 */
export type NamedAuditField = "setting" | "value" | "release";

/** Fields that are logged, per entity. Other fields are never logged. */
export const AUDITED_FIELDS: Record<
  AuditEntityType,
  readonly Exclude<AuditField, NamedAuditField>[]
> = {
  submit: ["status", "currentStepId", "visibility", "members", "emailAddress"],
  step: ["visibility", "members"],
  chat: ["visibility", "members"],
  vault: ["visibility", "members"],
  user: ["accessRights", "montageTeamId"],
  // These name their changes themselves (`namedChanges`).
  settings: [],
  partner: [],
  article: [],
  offer: [],
  document: [],
  invoice: [],
  equipment: [],
  company: [],
  companyAddress: [],
  supportAccess: [],
  menu: [],
  customField: [],
  role: [],
  mailText: [],
  automation: [],
  process: [],
  plan: [],
  subscription: [],
  questionnaire: [],
  pvConfigurator: [],
  assignment: [],
  settlement: [],
  contact: [],
  signature: [],
  payment: [],
  dataExport: [],
  legalText: [],
  news: [],
  import: [],
};

/** Mongo projection with the audited fields of an entity. */
export function auditProjection(entityType: AuditEntityType): string {
  return AUDITED_FIELDS[entityType].join(" ");
}

export interface AuditChange {
  field: AuditField;
  /**
   * For "members": the user the change is about (Mongo user id, or
   * "auth:<Clerk id>" for old entries without one). For a NamedAuditField:
   * the name to show.
   */
  key?: string;
  before: unknown;
  after: unknown;
}

export interface AuditActor {
  /** Clerk user id. */
  userId: string;
  /** Mongo `User._id`. */
  dbUserId: string;
}

/** Status badge of an Anfrage, without the subdocument id. */
function normalizeStatus(value: unknown): Record<string, string> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const status: Record<string, string> = {};
  for (const key of ["code", "message", "color"] as const) {
    if (typeof input[key] === "string") status[key] = input[key] as string;
  }
  return Object.keys(status).length ? status : null;
}

/**
 * Rights per member, sorted, one entry per user. Several entries for the
 * same user are merged, like `memberRightsFor` reads them. `modifiedAt` is
 * left out (it changes on every save) and so is `userAuthId` (it follows
 * from `userUid`, see `attachAccountIds`).
 */
export function membersByUser(value: unknown): Map<string, string[]> {
  const rights = new Map<string, Set<string>>();
  if (Array.isArray(value)) {
    for (const raw of value) {
      if (!raw || typeof raw !== "object") continue;
      const member = raw as {
        userUid?: unknown;
        userAuthId?: unknown;
        rights?: unknown;
      };
      const key =
        toObjectIdString(member.userUid) ??
        (typeof member.userAuthId === "string" && member.userAuthId
          ? `auth:${member.userAuthId}`
          : null);
      if (!key) continue;
      const set = rights.get(key) ?? new Set<string>();
      if (Array.isArray(member.rights)) {
        for (const right of member.rights) {
          if (typeof right === "string") set.add(right);
        }
      }
      rights.set(key, set);
    }
  }
  return new Map(
    Array.from(rights, ([key, set]) => [key, Array.from(set).sort()])
  );
}

function normalizeText(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

/**
 * The stored value of a field in a comparable form. A field missing in a
 * stored document counts as its schema default ("private", no rights).
 */
function normalizeField(
  field: Exclude<AuditField, "members" | NamedAuditField>,
  value: unknown
) {
  switch (field) {
    case "status":
      return normalizeStatus(value);
    case "visibility":
      return value == null ? "private" : String(value);
    case "emailAddress":
      return normalizeText(value);
    case "accessRights":
      return normalizeAccessRights(value).sort();
    case "montageTeamId":
    case "currentStepId":
      return toObjectIdString(value);
  }
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * The audited changes of one write.
 *
 * `before` is the stored document before the write, `null` if the write
 * created it. `after` holds the fields the write sets; audited fields it
 * does not set are not compared (they did not change). Members are compared
 * per user: one change per user who was added, removed or got other rights
 * (`null` = not a member).
 */
export function diffAudited(
  entityType: AuditEntityType,
  before: Record<string, unknown> | null,
  after: Record<string, unknown>
): AuditChange[] {
  const changes: AuditChange[] = [];
  for (const field of AUDITED_FIELDS[entityType]) {
    if (!Object.prototype.hasOwnProperty.call(after, field)) continue;

    if (field === "members") {
      const old = membersByUser(before?.members);
      const next = membersByUser(after.members);
      const keys = Array.from(
        new Set(Array.from(old.keys()).concat(Array.from(next.keys())))
      ).sort();
      for (const key of keys) {
        const was = old.get(key) ?? null;
        const now = next.get(key) ?? null;
        if (!same(was, now)) {
          changes.push({ field, key, before: was, after: now });
        }
      }
      continue;
    }

    const was = before === null ? null : normalizeField(field, before[field]);
    const now = normalizeField(field, after[field]);
    if (!same(was, now)) changes.push({ field, before: was, after: now });
  }
  return changes;
}

/**
 * Changes of the entry for a deleted entity: every audited field and every
 * member, from its last value to null (gone). A step, chat or vault always
 * has a visibility, so the deletion is always logged.
 */
export function deletionChanges(
  entityType: AuditEntityType,
  before: Record<string, unknown>
): AuditChange[] {
  const changes: AuditChange[] = [];
  for (const field of AUDITED_FIELDS[entityType]) {
    if (field === "members") {
      const members = membersByUser(before.members);
      for (const key of Array.from(members.keys()).sort()) {
        changes.push({
          field,
          key,
          before: members.get(key) ?? null,
          after: null,
        });
      }
      continue;
    }
    changes.push({
      field,
      before: normalizeField(field, before[field]),
      after: null,
    });
  }
  return changes;
}

/**
 * Changes under a name of their own, without those that change nothing. A
 * missing value counts as null (not there).
 */
export function namedChanges(
  field: NamedAuditField,
  changes: readonly { key: string; before: unknown; after: unknown }[]
): AuditChange[] {
  return changes
    .map(({ key, before, after }) => ({
      field,
      key,
      before: before ?? null,
      after: after ?? null,
    }))
    .filter((change) => !same(change.before, change.after));
}

/** Longest name kept with an entry (`label`). */
export const AUDIT_LABEL_MAX_LENGTH = 200;

/** Name of an entity for its entry, e.g. the title of a deleted step. */
export function auditLabel(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const label = value.replace(/\s+/g, " ").trim();
  return label ? label.slice(0, AUDIT_LABEL_MAX_LENGTH) : null;
}

/**
 * Entries that stay whatever the retention: the status history of an
 * Anfrage, with its current step (it belongs to the Anfrage, not to the
 * technical logs), and who released an offer, document or invoice.
 */
export function isKeptForever(
  entityType: AuditEntityType,
  changes: AuditChange[]
): boolean {
  return changes.some(
    (change) =>
      change.field === "release" ||
      (entityType === "submit" &&
        (change.field === "status" || change.field === "currentStepId"))
  );
}

/**
 * AUDIT_LOG_RETENTION_DAYS: number of days after which entries are deleted
 * (by the database, see the TTL index on `expiresAt`). Unset, "keep" or
 * anything else means keep (null) — a typo must never delete entries.
 */
export function parseAuditRetention(
  value: string | null | undefined
): number | null {
  const text = (value ?? "").trim();
  if (!/^\d+$/.test(text)) return null;
  const days = Number(text);
  return days > 0 ? days : null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** When the entry may be deleted; null = never. */
export function auditExpiresAt(
  entityType: AuditEntityType,
  changes: AuditChange[],
  retentionDays: number | null,
  now: Date
): Date | null {
  if (retentionDays === null || isKeptForever(entityType, changes)) return null;
  return new Date(now.getTime() + retentionDays * DAY_MS);
}

export const AUDIT_PAGE_SIZE = 50;
export const AUDIT_MAX_PAGE_SIZE = 200;

/**
 * Filter and page size for the admin list (GET …/admin/audit-log), newest
 * first. Query params, all optional:
 *   entityType — one of AUDIT_ENTITY_TYPES
 *   entityId   — one Anfrage, step, chat, vault, user …
 *   submitId   — everything about one Anfrage, its steps, chats and vaults
 *   actorId    — changes made by one user (Mongo id)
 *   field      — e.g. "status" for the status history
 *   cursor     — `nextCursor` of the previous page
 *   limit      — page size, max 200
 */
export function parseAuditQuery(
  params: URLSearchParams
): { filter: Record<string, unknown>; limit: number } | { error: string } {
  const filter: Record<string, unknown> = {};

  const entityType = params.get("entityType");
  if (entityType) {
    if (!(AUDIT_ENTITY_TYPES as readonly string[]).includes(entityType)) {
      return { error: "INVALID_ENTITY_TYPE" };
    }
    filter.entityType = entityType;
  }

  const ids = [
    ["entityId", "entityId"],
    ["submitId", "submitId"],
    ["actorId", "actor.dbUserId"],
  ] as const;
  for (const [param, path] of ids) {
    const raw = params.get(param);
    if (!raw) continue;
    const id = toObjectIdString(raw);
    if (!id) return { error: "INVALID_ID" };
    filter[path] = id;
  }

  const field = params.get("field");
  if (field) {
    if (!(AUDIT_FIELDS as readonly string[]).includes(field)) {
      return { error: "INVALID_FIELD" };
    }
    filter["changes.field"] = field;
  }

  const cursor = params.get("cursor");
  if (cursor) {
    const id = toObjectIdString(cursor);
    if (!id) return { error: "INVALID_CURSOR" };
    filter._id = { $lt: id };
  }

  const requested = Number(params.get("limit"));
  const limit =
    Number.isInteger(requested) && requested > 0
      ? Math.min(requested, AUDIT_MAX_PAGE_SIZE)
      : AUDIT_PAGE_SIZE;
  return { filter, limit };
}

/** Entry shape as the list route reads it (only what name lookups need). */
export interface AuditEntryIds {
  actor?: { dbUserId?: unknown } | null;
  entityType?: string;
  entityId?: unknown;
  changes?: {
    field?: string;
    key?: string;
    after?: unknown;
    before?: unknown;
  }[];
}

/**
 * User, team and step ids named in entries — actors, changed users,
 * members, Montageteams and current steps — so the list can show names
 * instead of ids.
 */
export function collectAuditRefs(entries: AuditEntryIds[]): {
  userIds: string[];
  teamIds: string[];
  stepIds: string[];
} {
  const userIds = new Set<string>();
  const teamIds = new Set<string>();
  const stepIds = new Set<string>();
  for (const entry of entries) {
    const actor = toObjectIdString(entry.actor?.dbUserId);
    if (actor) userIds.add(actor);
    if (entry.entityType === "user") {
      const user = toObjectIdString(entry.entityId);
      if (user) userIds.add(user);
    }
    for (const change of entry.changes ?? []) {
      if (change.field === "members" && change.key) {
        const member = toObjectIdString(change.key);
        if (member) userIds.add(member);
      }
      if (change.field === "montageTeamId") {
        for (const value of [change.before, change.after]) {
          const team = toObjectIdString(value);
          if (team) teamIds.add(team);
        }
      }
      if (change.field === "currentStepId") {
        for (const value of [change.before, change.after]) {
          const step = toObjectIdString(value);
          if (step) stepIds.add(step);
        }
      }
    }
  }
  return {
    userIds: Array.from(userIds),
    teamIds: Array.from(teamIds),
    stepIds: Array.from(stepIds),
  };
}
