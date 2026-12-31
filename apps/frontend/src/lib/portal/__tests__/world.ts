import { readdirSync } from "node:fs";
import { join } from "node:path";
import mongoose, { Types } from "mongoose";
import { NextRequest } from "next/server";
import { vi } from "vitest";
import {
  type MemoryDb,
  // Not a hook of React, whatever the name looks like.
  useMemoryDb as startMemoryDb,
} from "../../../../../../packages/frontend/backend/dashboard/src/calendar/__tests__/memoryDb";
import type { MailContent } from "../../../../../../packages/frontend/backend/dashboard/src/helper/api/email/invitationMail";
import type { Language } from "@com.synergy/frontend-backend-dashboard/portal/personal";
import { BACKEND } from "../../__tests__/sources";

/**
 * SYNERGIE and three companies on one database in memory, for tests with the
 * real routes and the real models. All names are invented. In a test:
 *
 *   vi.hoisted(() => { process.env.MONGODB_URI = "mongodb://not-used.invalid/test"; });
 *   vi.mock("@clerk/nextjs/server", async () => (await import("./world")).clerk);
 *   vi.mock("@com.synergy/frontend-backend-dashboard/sendDashboardMail",
 *     async () => (await import("./world")).mailbox);
 */

export const OPERATOR = "synergie";
/** Gives jobs away. */
export const HOLZ = "aaaaaaaaaaaaaaaaaaaaaaaa";
/** The Subfirma. */
export const DACH = "bbbbbbbbbbbbbbbbbbbbbbbb";
/** Has nothing to do with the others. */
export const ZAUN = "cccccccccccccccccccccccc";

export const id = (n: number) => String(n).padStart(24, "0");

/** Everybody who appears: `clerk_<name>` with `<name>@example.com`. */
export const PEOPLE = {
  /** Admin of SYNERGIE. */
  olga: id(1),
  /** Admin of Holz. */
  hanna: id(2),
  /** Monteur of Holz without a team. */
  hugo: id(3),
  /** Admin of Dach. */
  dora: id(4),
  /** Monteure of Dach without a team. */
  dirk: id(5),
  dana: id(6),
  /** Admin of Zaun. */
  zita: id(7),
  /** Belongs to no company. */
  karl: id(8),
  /** The customer of the project of Holz. */
  kira: id(9),
} as const;
export type Person = keyof typeof PEOPLE;

export const PROJECTS = {
  operator: id(11),
  holz: id(12),
  holzOther: id(13),
  dach: id(14),
} as const;

/** The mails of the test, with the company that sent them. */
export const mails: { to: string; subject: string; text: string }[] = [];
let userId: string | null = null;
const emails = new Map<string, string[]>();
/** Every call to Clerk that changes something there. */
export const clerkCalls: { what: string; with: unknown }[] = [];

/** Who signs in with the account of a company, and what they are in there. */
export const companyAccounts = new Map<
  string,
  { connectionId: string; domain: string; organizationIds: string[] }
>();

/** Deleted at Clerk by hand. */
export const goneOrganizations = new Set<string>();

const account = (key: string) => ({
  id: key,
  samlAccounts: companyAccounts.has(key)
    ? [
        {
          active: true,
          samlConnection: {
            id: companyAccounts.get(key)!.connectionId,
            domain: companyAccounts.get(key)!.domain,
          },
        },
      ]
    : [],
  raw: null,
  firstName: null,
  lastName: null,
  emailAddresses: (emails.get(key) ?? []).map((emailAddress) => ({
    id: emailAddress,
    emailAddress,
    verification: { status: "verified" },
  })),
  phoneNumbers: [],
  privateMetadata: {},
  publicMetadata: {},
});
const note =
  (what: string, answer: unknown = {}) =>
  async (...args: unknown[]) => {
    clerkCalls.push({ what, with: args[0] });
    return answer;
  };

export const clerk = {
  getAuth: () => ({ userId }),
  auth: () => ({ userId }),
  clerkClient: async () => ({
    users: {
      getUser: async (key: string) => account(key),
      getUserList: async ({ emailAddress }: { emailAddress: string[] }) => ({
        data: Array.from(emails.keys())
          .map(account)
          .filter((entry) =>
            entry.emailAddresses.some((own) =>
              emailAddress.includes(own.emailAddress)
            )
          ),
      }),
      updateUser: note("updateUser"),
      deleteUser: note("deleteUser"),
      getOrganizationMembershipList: async ({
        userId,
      }: {
        userId: string;
      }) => ({
        data: (companyAccounts.get(userId)?.organizationIds ?? []).map(
          (organizationId) => ({ organization: { id: organizationId } })
        ),
      }),
    },
    invitations: {
      createInvitation: note("createInvitation", {
        id: "inv_1",
        url: "https://accounts.example/ticket",
      }),
      revokeInvitation: note("revokeInvitation"),
    },
    organizations: {
      createOrganization: note("createOrganization", { id: "org_1" }),
      createOrganizationMembership: note("createOrganizationMembership"),
      deleteOrganizationMembership: note("deleteOrganizationMembership"),
      deleteOrganization: note("deleteOrganization"),
      getOrganization: async ({ organizationId }: Record<string, string>) => {
        if (goneOrganizations.has(organizationId)) {
          throw Object.assign(new Error("Not found"), { status: 404 });
        }
        return { id: organizationId };
      },
    },
    samlConnections: {
      createSamlConnection: note("createSamlConnection", {
        id: "samlc_1",
        acsUrl: "https://login.example/acs",
        spEntityId: "https://login.example/entity",
      }),
      updateSamlConnection: note("updateSamlConnection"),
      deleteSamlConnection: note("deleteSamlConnection"),
    },
  }),
};

const sendDashboardMail = async (
  to: string,
  content: MailContent,
  _attachments?: unknown,
  language?: Language
) => {
  const { areMailsOff } =
    await import("@com.synergy/frontend-backend-dashboard/platform/withoutMails");
  // The real one stops at the same place.
  if (areMailsOff()) return;
  const { inTheirLanguage } =
    await import("../../../../../../packages/frontend/backend/dashboard/src/helper/api/email/mailLanguage");
  const { subject, text } = await inTheirLanguage(to, content, language);
  mails.push({ to, subject, text });
};
export const mailbox = {
  sendDashboardMail,
  default: sendDashboardMail,
  sendDashboardMailEach: async (addresses: string[], content: MailContent) => {
    for (const to of addresses) await sendDashboardMail(to, content);
    return { sent: addresses, failed: [] };
  },
};

let db: MemoryDb;
export const memory = () => db;

let context: typeof import("@com.synergy/frontend-backend-dashboard/platform/companyContext");
let companies: typeof import("@com.synergy/frontend-backend-dashboard/platform/companies");
let features: typeof import("@com.synergy/frontend-backend-dashboard/platform/featureStore");

/** Once per file, in `beforeAll`: every model on the database in memory. */
export async function openWorld(): Promise<void> {
  vi.spyOn(mongoose, "connect").mockResolvedValue(mongoose);
  const folder = join(BACKEND, "db/models");
  const models: mongoose.Model<any>[] = [];
  for (const file of readdirSync(folder)) {
    if (!file.endsWith(".ts")) continue;
    const found = (await import(/* @vite-ignore */ join(folder, file))).default;
    if (found?.modelName) models.push(found);
  }
  context =
    await import("@com.synergy/frontend-backend-dashboard/platform/companyContext");
  companies =
    await import("@com.synergy/frontend-backend-dashboard/platform/companies");
  features =
    await import("@com.synergy/frontend-backend-dashboard/platform/featureStore");
  // Sums are beyond the database in memory: only counts of the operator.
  for (const model of models) {
    vi.spyOn(model, "aggregate").mockResolvedValue([] as never);
  }
  // Several models share the collection „settings“; the last one gives the
  // name under which all of them are kept.
  db = startMemoryDb(
    models.sort(
      (a, b) =>
        Number(a.modelName === "FeatureSettings") -
        Number(b.modelName === "FeatureSettings")
    )
  );
}

export const inCompany = <T>(company: string, work: () => T | Promise<T>) =>
  context.runAsCompany(company, work);

export const put = (model: string, doc: Record<string, any>): string => {
  const _id =
    typeof doc._id === "string" &&
    model !== "Company" &&
    Types.ObjectId.isValid(doc._id)
      ? new Types.ObjectId(doc._id)
      : (doc._id ?? new Types.ObjectId());
  db.of(model).set(String(_id), { ...doc, _id });
  return String(_id);
};
export const get = (model: string, key: string) => db.of(model).get(key);
export const all = (model: string): Record<string, any>[] =>
  Array.from(db.of(model).values());

/** Functions that are on in this company, with their settings. */
export async function switchOn(
  company: string,
  wanted: Record<string, object>
): Promise<void> {
  const key = company === OPERATOR ? "features" : `features:${company}`;
  db.of("FeatureSettings").set(key, {
    _id: key,
    ...(company === OPERATOR ? {} : { tenantId: company }),
    features: Object.fromEntries(
      Object.entries(wanted).map(([name, config]) => [
        name,
        { on: true, config },
      ])
    ),
  });
  await context.runAsCompany(company, features.clearFeatureCache);
}

export const setState = (company: string, state: string) => {
  get("Company", company)!.state = state;
  companies.clearCompanyCache();
};

/** Belongs to the company from now on. */
export const joinCompany = (
  company: string,
  person: Person,
  accessRights: string[] = [],
  active = true
) =>
  put("CompanyMember", {
    tenantId: company,
    userId: new Types.ObjectId(PEOPLE[person]),
    accessRights,
    montageTeamId: null,
    active,
    createdAt: new Date(2026, 0, all("CompanyMember").length + 1),
  });

/** The language of a company, for whoever chose none. */
export const speaks = (company: string, language: Language) =>
  put("CompanySettings", {
    _id: `company:${company}`,
    tenantId: company,
    language,
  });

export const asMember = (person: Person, rights: string[]) => ({
  userUid: new Types.ObjectId(PEOPLE[person]),
  userAuthId: `clerk_${person}`,
  rights,
});

/** Before every test: everybody and everything as described above. */
export async function resetWorld(): Promise<void> {
  db.clear();
  mails.length = 0;
  clerkCalls.length = 0;
  companyAccounts.clear();
  goneOrganizations.clear();
  emails.clear();
  companies.clearCompanyCache();
  for (const [name, _id] of Object.entries(PEOPLE)) {
    emails.set(`clerk_${name}`, [`${name}@example.com`]);
    put("User", {
      _id,
      createdUserAuthId: `clerk_${name}`,
      firstName: name[0].toUpperCase() + name.slice(1),
      lastName: "Muster",
      emailAddress: `${name}@example.com`,
      accessRights: name === "olga" ? ["all:*"] : [],
      accessRightsSyncedAt: new Date(),
      montageTeamId: null,
      status: "complete",
      verifications: { emailAddress: true, phoneNumber: false },
      createdAt: new Date(),
    });
  }
  const company = {
    state: "active",
    kind: "subcontractor",
    domains: [],
    look: {},
    createdAt: new Date(2026, 0, 1),
  };
  put("Company", { ...company, _id: HOLZ, name: "Holz Muster", slug: "holz" });
  put("Company", {
    ...company,
    _id: DACH,
    name: "Dach Muster",
    slug: "dach",
    domains: [
      { host: "portal.dach.example", purpose: "dashboard", state: "active" },
    ],
  });
  put("Company", { ...company, _id: ZAUN, name: "Zaun Muster", slug: "zaun" });
  joinCompany(HOLZ, "hanna", ["all:*"]);
  joinCompany(HOLZ, "hugo");
  joinCompany(DACH, "dora", ["all:*"]);
  joinCompany(DACH, "dirk");
  joinCompany(DACH, "dana");
  joinCompany(ZAUN, "zita", ["all:*"]);

  const project = (name: keyof typeof PROJECTS, over: object) =>
    put("Submit", {
      _id: PROJECTS[name],
      title: `Projekt ${name}`,
      data: {},
      members: [],
      emailAddress: "",
      createdAt: new Date(2026, 5, 1),
      ...over,
    });
  project("operator", { tenantId: OPERATOR });
  project("holz", {
    tenantId: HOLZ,
    emailAddress: "kira@example.com",
    members: [asMember("hanna", ["read", "write", "assignRights"])],
  });
  project("holzOther", { tenantId: HOLZ });
  project("dach", { tenantId: DACH });
  await switchOn(OPERATOR, {
    companies: {},
    companyAddresses: {},
    companySignUp: {},
  });
  for (const other of [HOLZ, DACH, ZAUN]) await switchOn(other, {});
}

export const as = (person: Person | null) => {
  userId = person && `clerk_${person}`;
};
/** Somebody new signs up with this address. */
export const signUp = (key: string, address: string) => {
  emails.set(key, [address]);
  userId = key;
};

export interface Ask {
  method?: string;
  host?: string;
  /** What the tab says: `x-company`. */
  company?: string;
  body?: unknown;
  headers?: Record<string, string>;
  /** Below `dashboard/`, where the route looks at the address itself. */
  path?: string;
  /** Which address of the dashboard is open. */
  locale?: "at-AT" | "en";
}

export const request = (
  path: string,
  {
    method,
    host = "synergie.cc",
    company,
    body,
    headers = {},
    locale = "at-AT",
  }: Ask = {}
) =>
  new NextRequest(`https://${host}/${locale}/api/dashboard/${path}`, {
    method: method ?? (body === undefined ? "GET" : "POST"),
    headers: {
      host,
      ...(company ? { "x-company": company } : {}),
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

type Method = (...args: any[]) => Promise<Response>;

/** Calls a route like Next does; the answer with its body, if it is JSON. */
export async function call(
  route: Record<string, unknown>,
  params: Record<string, string> = {},
  ask: Ask = {}
): Promise<{ status: number; body: any }> {
  const method = ask.method ?? (ask.body === undefined ? "GET" : "POST");
  const path = ask.path ?? (params.id ? `submits/${params.id}/steps/x` : "x");
  const response = await (route[method] as Method)(request(path, ask), {
    params: { locale: ask.locale ?? "at-AT", ...params },
  });
  const text = await response.text();
  let body: any = text;
  try {
    body = JSON.parse(text);
  } catch {
    // A file or nothing at all.
  }
  return { status: response.status, body };
}
