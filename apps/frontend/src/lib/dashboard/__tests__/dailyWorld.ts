import { NextRequest } from "next/server";
import mongoose, { Types } from "mongoose";
import { vi } from "vitest";
import {
  type MemoryDb,
  useMemoryDb as memoryDbFor,
} from "../../../../../../packages/frontend/backend/dashboard/src/calendar/__tests__/memoryDb";

/**
 * Two companies with people and projects for the tests of „Alltag“, on the
 * real routes and models. A test file mocks these itself, because
 * `vi.mock` counts only there:
 *
 *   vi.mock("@clerk/nextjs/server", async () =>
 *     (await import("./dailyWorld")).clerk());
 *   vi.mock("…/helper/api/email/sendDashboardMail", async () =>
 *     (await import("./dailyWorld")).mailer());
 */

process.env.MONGODB_URI = "mongodb://not-used.invalid/test";

export interface SentMail {
  to: string;
  subject: string;
  text: string;
  html: string;
  attachments?: { filename: string; content: Buffer }[];
}
export const state = { userId: null as string | null, mailFails: false };
export const mails: SentMail[] = [];

export const mailer = () => {
  const send = async (
    to: string,
    mail: Omit<SentMail, "to">,
    attachments?: SentMail["attachments"]
  ) => {
    if (state.mailFails) throw new Error("SMTP");
    mails.push({ to, ...mail, attachments });
  };
  return {
    sendDashboardMail: send,
    sendDashboardMailEach: async (
      addresses: string[],
      mail: Omit<SentMail, "to">
    ) => {
      for (const to of addresses) await send(to, mail);
      return { sent: addresses, failed: [] };
    },
    default: send,
  };
};

export const clerk = () => ({
  getAuth: () => ({ userId: state.userId }),
  clerkClient: async () => ({
    users: {
      getUser: async (id: string) => ({
        id,
        emailAddresses: [
          {
            id: "main",
            emailAddress: `${id.replace("clerk_", "")}@example.com`,
            verification: { status: "verified" },
          },
        ],
        phoneNumbers: [],
        privateMetadata: {},
        publicMetadata: {},
      }),
    },
  }),
});

export const HOLZ = "aaaaaaaaaaaaaaaaaaaaaaaa";
export const id = (n: number) => String(n).padStart(24, "0");
export const oid = (value: string) => new Types.ObjectId(value);

/**
 * olga: admin of the operator. otto: its office, reads every Anfrage. petra:
 * may add projects, sees only her own. preis: offers and prices. mario: crew.
 * karl: customer of PROJECT. fremd: an account, nothing else. hanna: admin of
 * Holz Muster.
 */
export const PEOPLE = {
  olga: { _id: id(1), rights: ["all:*"] },
  otto: { _id: id(2), rights: ["all:submits", "submit:*"] },
  petra: { _id: id(3), rights: ["submit:*"] },
  preis: { _id: id(4), rights: ["offer:*", "offer:release"] },
  mario: { _id: id(5), rights: [], montageTeamId: id(40) },
  karl: { _id: id(6), rights: [] },
  fremd: { _id: id(7), rights: [] },
  hanna: { _id: id(8), rights: [] },
} as const;
export type Person = keyof typeof PEOPLE;

/** Karl's; Mario takes part. Another one of the operator; one of Holz. */
export const PROJECT = id(11);
export const OTHER_PROJECT = id(12);
export const HOLZ_PROJECT = id(13);
export const STEP = id(21);
export const PRIVATE_STEP = id(22);
export const OTHER_STEP = id(23);
export const HOLZ_STEP = id(24);

/** An answer of the questionnaire. */
export const answers = (fields: Record<string, string>) => ({
  kontakt: {
    title: "Kontakt",
    form: Object.fromEntries(
      Object.entries(fields).map(([key, inputValue]) => [
        key,
        { uid: `submit-form-${key}`, selected: { inputValue } },
      ])
    ),
  },
});

const MODELS = [
  "acceptance",
  "accessRequest",
  "asset",
  "auditLog",
  "automationRun",
  "booking",
  "chat",
  "checkNote",
  "company",
  "companyMember",
  "companySettings",
  "companySetup",
  "contact",
  "customValues",
  "extraService",
  "failure",
  "fileAccess",
  "fileRemoval",
  "handoverFolder",
  "invitation",
  "invoice",
  "invoiceLetter",
  "payment",
  "billOfMaterials",
  "materialRequest",
  "article",
  "rateLimitCounter",
  "searchEntry",
  "task",
  "notice",
  "equipmentDay",
  "supportAccess",
  "subscription",
  "jobRun",
  "workTime",
  "message",
  "messageRead",
  "montageTeamApplication",
  "offer",
  "personalSetup",
  "projectClosing",
  "settings",
  "settingsVersion",
  "signedDocument",
  "step",
  "stepReminder",
  "stepTemplate",
  "stepTemplateSettings",
  "submit",
  "team",
  "teamDayOccupancy",
  "user",
  "vault",
  "workDocument",
  // Shares its collection with the other settings: the last one counts.
  "featureSettings",
];

type Route = Record<string, (...args: any[]) => Promise<Response>>;

export class World {
  constructor(
    readonly db: MemoryDb,
    readonly context: typeof import("@com.synergy/frontend-backend-dashboard/platform/companyContext"),
    private features: typeof import("@com.synergy/frontend-backend-dashboard/platform/featureStore"),
    private setups: typeof import("@com.synergy/frontend-backend-dashboard/builder/setupStore"),
    private companies: typeof import("@com.synergy/frontend-backend-dashboard/platform/companies")
  ) {}

  put(model: string, doc: Record<string, any>): string {
    const _id =
      model !== "Company" &&
      typeof doc._id === "string" &&
      Types.ObjectId.isValid(doc._id)
        ? oid(doc._id)
        : (doc._id ?? new Types.ObjectId());
    this.db.of(model).set(String(_id), {
      tenantId: "synergie",
      ...(model === "User" || model === "Company"
        ? { tenantId: undefined }
        : {}),
      ...doc,
      _id,
    });
    return String(_id);
  }

  get = (model: string, docId: string) => this.db.of(model).get(docId);
  list = (model: string) => Array.from(this.db.of(model).values());

  /** Which functions are on, with their settings; `companies` always is. */
  async setSwitches(
    switches: Record<string, object | true>,
    company = "synergie"
  ): Promise<void> {
    const key = company === "synergie" ? "features" : `features:${company}`;
    this.db.of("FeatureSettings").set(key, {
      _id: key,
      ...(company === "synergie" ? {} : { tenantId: company }),
      features: Object.fromEntries(
        Object.entries({ companies: true, ...switches }).map(
          ([name, config]) => [
            name,
            { on: true, config: config === true ? {} : config },
          ]
        )
      ),
    });
    await this.forgetCaches();
  }

  async forgetCaches() {
    this.companies.clearCompanyCache();
    for (const company of ["synergie", HOLZ]) {
      await this.in(company, async () => {
        this.features.clearFeatureCache();
        this.setups.clearSetupCache();
      });
    }
  }

  in = <T>(company: string, work: () => Promise<T>): Promise<T> =>
    this.context.runAsCompany(company, work);

  /** Everybody and everything from above, and nothing else. */
  async reset() {
    this.db.clear();
    mails.length = 0;
    state.mailFails = false;
    const now = new Date();
    for (const [name, person] of Object.entries(PEOPLE)) {
      this.put("User", {
        _id: person._id,
        createdUserAuthId: `clerk_${name}`,
        firstName: name[0].toUpperCase() + name.slice(1),
        lastName: "Muster",
        emailAddress: `${name}@example.com`,
        accessRights: [...person.rights],
        accessRightsSyncedAt: now,
        montageTeamId: "montageTeamId" in person ? person.montageTeamId : null,
        status: "complete",
        createdAt: now,
      });
    }
    this.put("Company", {
      _id: HOLZ,
      name: "Holz Muster",
      slug: "holz",
      state: "active",
      kind: "business",
      domains: [],
      look: {},
    });
    this.put("CompanyMember", {
      tenantId: HOLZ,
      userId: oid(PEOPLE.hanna._id),
      accessRights: ["all:*"],
      montageTeamId: null,
      active: true,
      createdAt: now,
    });
    this.put("Team", { _id: id(40), name: "Team Muster", active: true });
    const project = (
      _id: string,
      title: string,
      customer: string,
      more: object = {}
    ) =>
      this.put("Submit", {
        _id,
        title,
        data: answers({
          name: customer,
          telephone: "0664 123 45 67",
          "textarea-address": "Musterweg 1\n8010 Graz",
        }),
        emailAddress: "",
        members: [],
        createdAt: now,
        ...more,
      });
    project(PROJECT, "Dach Karl", "Karl Kunde", {
      emailAddress: "karl@example.com",
      members: [{ userUid: PEOPLE.mario._id, rights: ["read"] }],
      currentStepId: oid(STEP),
    });
    project(OTHER_PROJECT, "Garage Müller", "Berta Müller", {
      emailAddress: "berta@example.com",
      members: [{ userUid: PEOPLE.petra._id, rights: ["read", "write"] }],
    });
    project(HOLZ_PROJECT, "Stall Müller", "Anton Müller", {
      tenantId: HOLZ,
      emailAddress: "anton@example.com",
    });
    const step = (
      _id: string,
      submitId: string,
      title: string,
      visibility: string,
      more: object = {}
    ) =>
      this.put("Step", {
        _id,
        submitId: oid(submitId),
        title,
        visibility,
        members: [],
        tasks: [],
        order: 1,
        createdAt: now,
        ...more,
      });
    step(STEP, PROJECT, "Montage vorbereiten", "public", {
      members: [{ userUid: PEOPLE.mario._id, rights: ["read", "edit"] }],
    });
    step(PRIVATE_STEP, PROJECT, "Kalkulation prüfen", "private", { order: 2 });
    step(OTHER_STEP, OTHER_PROJECT, "Garage vermessen", "private");
    step(HOLZ_STEP, HOLZ_PROJECT, "Balken bestellen", "private", {
      tenantId: HOLZ,
    });
    await this.forgetCaches();
  }

  /**
   * Calls a method of a real route as somebody, in a company if they chose
   * one: `GET` unless there is a body.
   */
  async call(
    who: Person | null | [Person, string],
    route: Route,
    params: Record<string, string> = {},
    {
      body,
      method,
      query = "",
    }: { body?: unknown; method?: string; query?: string } = {}
  ): Promise<{ status: number; body: any; response: Response }> {
    const [person, company] = Array.isArray(who) ? who : [who, null];
    state.userId = person && `clerk_${person}`;
    const verb = method ?? (body === undefined ? "GET" : "POST");
    const response = await route[verb](
      new NextRequest(`https://synergie.cc/at-AT/api/dashboard/x${query}`, {
        method: verb,
        headers: {
          host: "synergie.cc",
          ...(company ? { "x-company": company } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
      { params: { locale: "at-AT", ...params } }
    );
    const isJson = response.headers
      .get("content-type")
      ?.includes("application/json");
    return {
      status: response.status,
      body: isJson ? await response.clone().json() : null,
      response,
    };
  }
}

export async function createWorld(): Promise<World> {
  vi.spyOn(mongoose, "connect").mockResolvedValue(mongoose);
  const models = [];
  for (const name of MODELS) {
    models.push(
      (
        await import(
          `../../../../../../packages/frontend/backend/dashboard/src/db/models/${name}.ts`
        )
      ).default
    );
  }
  const [context, features, setups, companies] = await Promise.all([
    import("@com.synergy/frontend-backend-dashboard/platform/companyContext"),
    import("@com.synergy/frontend-backend-dashboard/platform/featureStore"),
    import("@com.synergy/frontend-backend-dashboard/builder/setupStore"),
    import("@com.synergy/frontend-backend-dashboard/platform/companies"),
  ]);
  return new World(memoryDbFor(models), context, features, setups, companies);
}
