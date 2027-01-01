/** What the company has already, as far as the lists of an import need it. Server only. */
import type { ArticleInterface } from "../db/models/article";
import Article from "../db/models/article";
import Booking from "../db/models/booking";
import Contact, { type ContactInterface } from "../db/models/contact";
import Invoice from "../db/models/invoice";
import Partner from "../db/models/partner";
import Submit, { NOT_SAMPLE } from "../db/models/submit";
import Team from "../db/models/team";
import TeamDayOccupancy from "../db/models/teamDayOccupancy";
import User from "../db/models/user";
import { personLabel } from "../auth/invitations";
import { readContact } from "../daily/contacts";
import { say } from "../language/serverLanguage";
import { listMembers } from "../platform/companyMembers";
import { isFeatureOn } from "../platform/featureStore";
import { formatDay, todayInVienna } from "../platform/inputs";
import { loadServices } from "../services/serviceStore";
import { activeBookings } from "../scheduling/bookingState";
import { getConfig } from "../scheduling/config";
import { isWorkingDay } from "../scheduling/dates";
import { loadTemplates } from "../templates/templateStore";
import type { Known } from "./plan";
import type { ImportTable } from "./run";
import { IMPORT_TARGETS, type ImportTarget, TARGET_KEYS } from "./targets";
import { readDay, wordKey } from "./values";

/** What this company can take over: what it works with. */
export async function allowedTargets(): Promise<ImportTarget[]> {
  const isOn = await Promise.all(
    TARGET_KEYS.map((target) => {
      const { feature } = IMPORT_TARGETS[target];
      return feature === null || isFeatureOn(feature);
    })
  );
  return TARGET_KEYS.filter((_, index) => isOn[index]);
}

const text = (value: unknown): string =>
  typeof value === "string" ? value : "";

async function people(): Promise<Known["people"]> {
  const members = await listMembers();
  const users = await User.find(
    { _id: { $in: members.map(({ userId }) => userId) } },
    "firstName lastName emailAddress"
  ).lean<
    ({ _id: unknown; emailAddress?: string } & Parameters<
      typeof personLabel
    >[0])[]
  >();
  return users.map((user) => ({
    key: String(user._id),
    name: personLabel(user),
    email: text(user.emailAddress),
  }));
}

/** Only from the first day a list names: older ones cannot be in the way. */
async function busyDays(from: string): Promise<string[]> {
  const taken = await TeamDayOccupancy.find(
    {
      dateKey: { $gte: from },
      $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
    },
    "teamId dateKey"
  ).lean<{ teamId: unknown; dateKey: string }[]>();
  return taken.map(({ teamId, dateKey }) => `${String(teamId)}:${dateKey}`);
}

/** The first day of an appointment that stands in the rows. */
export function firstDay(
  tables: readonly {
    table: ImportTable;
    rows: readonly { cells: string[] }[];
  }[]
): string {
  let first = "9999-12-31";
  for (const { table, rows } of tables) {
    const index = table.mapping.indexOf("booking.day");
    if (index < 0) continue;
    for (const { cells } of rows) {
      const day = readDay(cells[index] ?? "");
      if (day && day < first) first = day;
    }
  }
  return first;
}

interface StoredProject {
  _id: unknown;
  title?: string;
  contactId?: unknown;
  services?: { key: string }[];
  importId?: unknown;
  createdAt?: Date;
}

export async function loadKnown(
  tables: readonly {
    table: ImportTable;
    rows: readonly { cells: string[] }[];
  }[]
): Promise<Known> {
  const targets = new Set(
    tables
      .filter(({ table }) => table.isOn)
      .flatMap(({ table }) => table.targets)
  );
  const has = (...some: ImportTarget[]) => some.some((key) => targets.has(key));
  const needsCustomers = Array.from(targets).some((key) => key !== "article");
  const needsProjects = has("project", "booking", "task", "invoice");
  const hasContacts = await isFeatureOn("contacts");
  const none = <T>(): Promise<T[]> => Promise.resolve([]);

  const [
    contacts,
    projects,
    articles,
    dealers,
    services,
    templates,
    teams,
    members,
    invoices,
    booked,
    busy,
    cfg,
  ] = await Promise.all([
    needsCustomers && hasContacts
      ? Contact.find(
          { mergedInto: null, deletedAt: null },
          "-words -typoKeys -merges -apartFrom"
        ).lean<ContactInterface[]>()
      : none<ContactInterface>(),
    needsProjects
      ? Submit.find(
          NOT_SAMPLE,
          "title contactId services importId createdAt"
        ).lean<StoredProject[]>()
      : none<StoredProject>(),
    has("article")
      ? Article.find({}, "-earlierPrices").lean<ArticleInterface[]>()
      : none<ArticleInterface>(),
    has("article")
      ? Partner.find({ kind: "dealer" }, "name").lean<
          { _id: unknown; name: string }[]
        >()
      : none<{ _id: unknown; name: string }>(),
    has("project") ? loadServices() : none<never>(),
    has("project") ? loadTemplates() : none<never>(),
    has("booking")
      ? Team.find({ active: true }, "name").lean<
          { _id: unknown; name: string }[]
        >()
      : none<{ _id: unknown; name: string }>(),
    has("task") ? people() : none<never>(),
    has("invoice") ? Invoice.distinct("number", {}) : none<unknown>(),
    has("booking")
      ? Booking.distinct("inquiryId", activeBookings())
      : none<unknown>(),
    has("booking") ? busyDays(firstDay(tables)) : none<string>(),
    getConfig(),
  ]);

  return {
    contacts: contacts.map((doc) => ({
      _id: String(doc._id),
      contact: readContact(doc),
    })),
    projects: projects.map((doc) => ({
      _id: String(doc._id),
      title: text(doc.title),
      ...(!text(doc.title) && doc.createdAt
        ? {
            label: say(
              `Anfrage vom ${formatDay(todayInVienna(new Date(doc.createdAt)))}`
            ),
          }
        : {}),
      contactId: doc.contactId ? String(doc.contactId) : null,
      services: (doc.services ?? []).map(({ key }) => key),
      // Else it is the day it was entered here, not that of the Anfrage.
      day:
        doc.importId && doc.createdAt
          ? todayInVienna(new Date(doc.createdAt))
          : null,
    })),
    articles: articles.map((doc) => ({
      _id: String(doc._id),
      partnerId: doc.partnerId ? String(doc.partnerId) : null,
      number: doc.number ?? "",
      name: doc.name,
      unit: doc.unit,
      cents: doc.price?.cents ?? null,
    })),
    dealers: dealers.map(({ _id, name }) => ({ key: String(_id), name })),
    services: services
      .filter(({ isOn }) => isOn)
      .map(({ key, name }) => ({ key, name })),
    steps: unique(
      templates.flatMap(({ steps }) => steps.map(({ title }) => title))
    ),
    teams: teams.map(({ _id, name }) => ({ key: String(_id), name })),
    people: members,
    invoiceNumbers: (invoices as unknown[]).map(text).filter(Boolean),
    bookedProjects: (booked as unknown[]).map(String),
    busyDays: busy,
    isWorkday: (day) => isWorkingDay(day, cfg),
    hasContacts,
  };
}

function unique(titles: readonly string[]): string[] {
  const seen = new Map<string, string>();
  for (const title of titles) {
    if (title && !seen.has(wordKey(title))) seen.set(wordKey(title), title);
  }
  return Array.from(seen.values());
}
