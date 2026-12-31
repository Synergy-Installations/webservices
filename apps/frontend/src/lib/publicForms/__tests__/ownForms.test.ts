import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import mongoose, { Types } from "mongoose";
import {
  MemoryDb,
  useMemoryDb,
} from "../../../../../../packages/frontend/backend/dashboard/src/calendar/__tests__/memoryDb";

/**
 * An own questionnaire from the first look to the Anfrage, through the real
 * page and routes: in which company it lands, who gets mail, and what is
 * refused.
 */

// Never connects: `mongoose.connect` is replaced below.
const { state } = vi.hoisted(() => {
  process.env.MONGODB_URI = "mongodb://not-used.invalid/test";
  process.env.UPLOAD_TOKEN_SECRET = "only-for-this-test";
  process.env.BUNNY_UPLOAD_ENDPOINT = "https://upload.example";
  process.env.RESEND_API_KEY = "not-used";
  return {
    state: {
      host: "synergie.cc",
      mails: [] as {
        from: string;
        to: string;
        replyTo?: string;
        subject: string;
        text: string;
        html: string;
      }[],
      mailError: null as { name: string; message: string } | null,
    },
  };
});
vi.mock("resend", () => ({
  Resend: class {
    emails = {
      send: async (mail: (typeof state.mails)[number]) => {
        state.mails.push(mail);
        return { error: state.mailError };
      },
    };
  },
}));
vi.mock("next/headers", () => ({
  headers: () => new Headers({ host: state.host }),
}));
// Nobody signs in here: asking Clerk would be a mistake.
vi.mock("@clerk/nextjs/server", () => ({
  getAuth: () => {
    throw new Error("NO_CLERK_HERE");
  },
  clerkClient: () => {
    throw new Error("NO_CLERK_HERE");
  },
}));

const HOLZ = "aaaaaaaaaaaaaaaaaaaaaaaa";
const GLAS = "bbbbbbbbbbbbbbbbbbbbbbbb";
const hanna = "000000000000000000000006";
const PRIVACY = "https://holz.example/datenschutz";
const ROUTES = "../../../app/[locale]/api/forms/[company]/[slug]";
const DATA = "@com.synergy/frontend-backend-dashboard";

vi.setConfig({ testTimeout: 30_000 });

let db: MemoryDb;
let context: typeof import("@com.synergy/frontend-backend-dashboard/platform/companyContext");
let features: typeof import("@com.synergy/frontend-backend-dashboard/platform/featureStore");
let setupStore: typeof import("@com.synergy/frontend-backend-dashboard/builder/setupStore");
let companies: typeof import("@com.synergy/frontend-backend-dashboard/platform/companies");
let store: typeof import("@com.synergy/frontend-backend-dashboard/forms/formStore");
let starters: typeof import("@com.synergy/frontend-backend-dashboard/forms/starters");
let visits: typeof import("@com.synergy/frontend-backend-dashboard/forms/visit");
let pages: typeof import("../ownFormPage");

const put = (model: string, doc: Record<string, any>) => {
  const _id = doc._id ?? new Types.ObjectId();
  db.of(model).set(String(_id), { ...doc, _id });
};

beforeAll(async () => {
  vi.spyOn(mongoose, "connect").mockResolvedValue(mongoose);
  const names = [
    "user",
    "submit",
    "step",
    "auditLog",
    "automationRun",
    "company",
    "companyMember",
    "companySetup",
    "projectClosing",
    "questionnaire",
    "questionnaireDay",
    "questionnaireVersion",
    "rateLimitCounter",
    "settings",
    "stepTemplate",
    "stepTemplateSettings",
    "companySettings",
    // Shares its collection with the other settings: the last one counts.
    "featureSettings",
  ];
  const models = await Promise.all(
    names.map(
      async (name) =>
        (
          await import(
            `../../../../../../packages/frontend/backend/dashboard/src/db/models/${name}.ts`
          )
        ).default
    )
  );
  context = await import(`${DATA}/platform/companyContext`);
  features = await import(`${DATA}/platform/featureStore`);
  setupStore = await import(`${DATA}/builder/setupStore`);
  companies = await import(`${DATA}/platform/companies`);
  store = await import(`${DATA}/forms/formStore`);
  starters = await import(`${DATA}/forms/starters`);
  visits = await import(`${DATA}/forms/visit`);
  pages = await import("../ownFormPage");
  db = useMemoryDb(models);
}, 60_000);

const inHolz = <T>(work: () => Promise<T>) => context.runAsCompany(HOLZ, work);

async function setSwitches(
  switches: Record<string, Record<string, unknown> | null>
) {
  for (const tenantId of ["synergie", HOLZ]) {
    const _id = tenantId === HOLZ ? `features:${HOLZ}` : "features";
    db.of("FeatureSettings").set(_id, {
      _id,
      tenantId,
      features: Object.fromEntries(
        Object.entries({ companies: {}, ...switches })
          .filter(([, config]) => config)
          .map(([key, config]) => [key, { on: true, config }])
      ),
    });
  }
  companies.clearCompanyCache();
  for (const company of ["synergie", HOLZ, GLAS]) {
    await context.runAsCompany(company, async () => {
      features.clearFeatureCache();
      setupStore.clearSetupCache();
    });
  }
}

let formId = "";

beforeEach(async () => {
  db.clear();
  state.mails = [];
  state.mailError = null;
  state.host = "synergie.cc";
  for (const [_id, slug, name] of [
    [HOLZ, "holz", "Holz Muster"],
    [GLAS, "glas", "Glas Muster"],
  ]) {
    put("Company", {
      _id,
      slug,
      name,
      state: "active",
      kind: "business",
      domains: [],
      look: {},
    });
  }
  put("User", {
    _id: new Types.ObjectId(hanna),
    createdUserAuthId: "clerk_hanna",
    firstName: "Hanna",
    emailAddress: "hanna@example.com",
    status: "complete",
    createdAt: new Date(),
  });
  put("CompanyMember", {
    tenantId: HOLZ,
    userId: new Types.ObjectId(hanna),
    accessRights: ["all:*"],
    montageTeamId: null,
    active: true,
    createdAt: new Date(),
  });
  await setSwitches({
    questionnaires: { perDay: 2, minSeconds: 5, maxFileMb: 1 },
    questionnaireEmbed: {},
  });
  await inHolz(async () => {
    const form = await store.createForm({
      name: "Kontakt",
      definition: starters.starterDefinition("contact"),
      websites: ["https://holz.example"],
    });
    formId = String(form._id);
    await store.publishForm(formId, 1, hanna);
    await setupStore.writeSetup(
      "forms",
      { websites: ["https://holz.example"], privacyUrl: PRIVACY },
      0
    );
    setupStore.clearSetupCache();
  });
});

const openPage = (company = "holz", isEmbedded = false) =>
  pages.loadFormPage(company, "kontakt", isEmbedded);

/** Somebody who has read for a while. */
async function visit() {
  const page = await openPage();
  expect(page).not.toBeNull();
  const { version } = visits.readVisit(page!.visit)!;
  const token = visits.startVisit({ id: formId, version }, Date.now() - 60_000);
  const questions = page!.definition.pages.flatMap(
    ({ questions: list }) => list
  );
  const answers = Object.fromEntries(
    questions.flatMap(({ key, kind, options }): [string, unknown][] => {
      switch (kind) {
        case "contact":
          return [
            [
              key,
              { name: "Gast Muster", email: "gast@example.com", phone: "" },
            ],
          ];
        case "consent":
          return [[key, true]];
        case "text":
          return [[key, "Bitte um Rückruf"]];
        case "choice":
        case "cards":
          return [[key, options[0].key]];
        default:
          return [];
      }
    })
  );
  return { page: page!, visit: token, answers };
}

async function post(
  route: "submit" | "upload" | "count" | "dates",
  body: object,
  { company = "holz", headers = {} as Record<string, string> } = {}
) {
  const { POST } = await import(`${ROUTES}/${route}/route`);
  const response: Response = await POST(
    new NextRequest(
      `https://${state.host}/at-AT/api/forms/${company}/kontakt/${route}`,
      {
        method: "POST",
        headers: {
          host: state.host,
          "x-forwarded-for": "203.0.113.7",
          ...headers,
        },
        body: JSON.stringify(body),
      }
    ),
    { params: { locale: "at-AT", company, slug: "kontakt" } }
  );
  return { status: response.status, body: await response.json() };
}

const stored = () => Array.from(db.of("Submit").values());

describe("the page", () => {
  it("shows what is online, and nothing about the office", async () => {
    const page = await openPage();
    expect(page).toMatchObject({
      company: { name: "Holz Muster", privacyUrl: PRIVACY },
      api: "/at-AT/api/forms/holz/kontakt",
      embeddedOn: null,
    });
    expect(page!.definition).not.toHaveProperty("recipients");
    expect(page!.definition).not.toHaveProperty("mail");
    expect((await openPage("holz", true))!.embeddedOn).toEqual([
      "https://holz.example",
      "https://www.holz.example",
    ]);
  });

  it("is nowhere else", async () => {
    expect(await openPage("glas")).toBeNull();
    expect(await openPage("synergie")).toBeNull();
    expect(await openPage("unbekannt")).toBeNull();
    state.host = "glas.synergie.cc";
    expect(await openPage()).toBeNull();
    state.host = "holz.synergie.cc";
    expect(await openPage()).not.toBeNull();
  });

  it("goes with its switch", async () => {
    await setSwitches({ questionnaires: {} });
    expect(await openPage("holz", true)).toBeNull();
    expect(await openPage()).not.toBeNull();
    await setSwitches({});
    expect(await openPage()).toBeNull();
  });
});

describe("sending", () => {
  it("makes one Anfrage in the company of the questionnaire", async () => {
    const { visit: token, answers } = await visit();
    const first = await post("submit", { visit: token, answers });
    expect(first).toMatchObject({
      status: 201,
      body: { data: { montage: null } },
    });
    // The answer got lost and the visitor sends again.
    expect((await post("submit", { visit: token, answers })).status).toBe(201);
    const [submit, ...more] = stored();
    expect(more).toEqual([]);
    expect(submit).toMatchObject({
      tenantId: HOLZ,
      source: "questionnaire",
      title: "Kontakt",
      emailAddress: "gast@example.com",
      questionnaire: { id: formId, version: 1, name: "Kontakt" },
    });
  });

  it("writes in the name of the company, to its office and the customer", async () => {
    const { visit: token, answers } = await visit();
    await post("submit", { visit: token, answers });
    expect(state.mails.map(({ to }) => to).sort()).toEqual([
      "gast@example.com",
      "hanna@example.com",
    ]);
    const [customer, office] = ["gast", "hanna"].map(
      (name) => state.mails.find(({ to }) => to.startsWith(name))!
    );
    expect(office.replyTo).toBe("gast@example.com");
    expect(office.text).toContain("Bitte um Rückruf");
    expect(customer.from).toContain("Holz Muster");
    expect(customer.subject).toBe("Ihre Anfrage bei Holz Muster");
    expect(customer.text).toContain("/sign-up?redirect_url=");
    expect(`${customer.subject} ${customer.text}`).not.toMatch(/synergie /i);
    // Typed by anybody, so never sent on to an address nobody checked.
    expect(customer.html).not.toContain("Gast Muster");
    expect(customer.html).not.toContain("Bitte um Rückruf");
  });

  it("is kept if the mails do not go out", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    state.mailError = { name: "down", message: "no" };
    const { visit: token, answers } = await visit();
    expect((await post("submit", { visit: token, answers })).status).toBe(201);
    expect(stored()).toHaveLength(1);
  });

  it("tells programs nothing and stores nothing for them", async () => {
    const { visit: token, answers } = await visit();
    expect(
      (await post("submit", { visit: token, answers, extraNote: "x" })).status
    ).toBe(201);
    expect(stored()).toEqual([]);
    expect(state.mails).toEqual([]);
  });

  it("needs a visit of ours, some seconds, and our own page", async () => {
    const { visit: token, answers } = await visit();
    expect((await post("submit", { answers })).status).toBe(400);
    expect((await post("submit", { visit: `${token}x`, answers })).status).toBe(
      400
    );
    expect(
      (
        await post(
          "submit",
          { visit: token, answers },
          { headers: { origin: "https://evil.example" } }
        )
      ).status
    ).toBe(403);
    expect(
      (await post("submit", { visit: token, answers }, { company: "glas" }))
        .status
    ).toBe(404);
    const quick = (await openPage())!.visit;
    expect((await post("submit", { visit: quick, answers })).status).toBe(429);
    expect(stored()).toEqual([]);
  });

  it("says what is missing", async () => {
    const { visit: token } = await visit();
    const { status, body } = await post("submit", {
      visit: token,
      answers: {},
    });
    expect(status).toBe(400);
    expect(Object.keys(body.fields).length).toBeGreaterThan(1);
  });

  it("stops at the limit of the day and tells the office once", async () => {
    const send = async () => {
      const { visit: token, answers } = await visit();
      return (await post("submit", { visit: token, answers })).status;
    };
    expect([await send(), await send(), await send(), await send()]).toEqual([
      201, 201, 429, 429,
    ]);
    expect(stored()).toHaveLength(2);
    expect(
      state.mails.filter(({ subject }) => subject.includes("Tagesgrenze"))
    ).toHaveLength(1);
  });

  it("goes on in the version somebody began, until it is retired", async () => {
    const { visit: token, answers } = await visit();
    await inHolz(async () => {
      await store.saveForm(formId, 1, {
        draft: starters.starterDefinition("visit"),
      });
      await store.publishForm(formId, 2, hanna);
    });
    expect((await post("submit", { visit: token, answers })).status).toBe(201);
    expect(stored()[0]).toMatchObject({ questionnaire: { version: 1 } });
    const later = await visit();
    await inHolz(() => store.retireForm(formId, true));
    expect((await post("submit", { visit: later.visit, answers })).status).toBe(
      404
    );
  });
});

describe("files", () => {
  /** The starter has no files, so put a question for them online. */
  const askForFiles = () =>
    inHolz(async () => {
      const definition = starters.starterDefinition("contact");
      const { emptyQuestion } = await import(`${DATA}/forms/definition`);
      definition.pages[0].questions.push({
        ...emptyQuestion("files", "fotos"),
        title: "Fotos",
        fileKinds: "photos",
      });
      await store.saveForm(formId, 1, { draft: definition });
      await store.publishForm(formId, 2, hanna);
    });
  const photo = {
    question: "fotos",
    filename: "Dach.jpg",
    contentType: "image/jpeg",
    size: 2000,
  };

  it("get a place in the folder of the company, only where asked for", async () => {
    await askForFiles();
    const { visit: token } = await visit();
    const { status, body } = await post("upload", { visit: token, ...photo });
    expect(status).toBe(200);
    expect(body.path).toMatch(
      new RegExp(`${HOLZ}/.*funnel/fragebogen-[a-f0-9]{24}/[^/]*Dach\\.jpg$`)
    );
    for (const wrong of [
      { question: "gibtesnicht" },
      { filename: "seite.html", contentType: "text/html" },
      { filename: "Plan.pdf", contentType: "application/pdf" },
      { size: 2 * 1024 * 1024 },
    ]) {
      expect(
        (await post("upload", { visit: token, ...photo, ...wrong })).status
      ).toBe(400);
    }
  });

  it("of somebody else are not taken along", async () => {
    await askForFiles();
    const own = await visit();
    const other = await visit();
    const place = async (token: string) =>
      (await post("upload", { visit: token, ...photo })).body.path as string;
    const mine = await place(own.visit);
    const theirs = await place(other.visit);
    const file = (path: string) => ({ ...photo, name: "Dach.jpg", path });
    const { status } = await post("submit", {
      visit: own.visit,
      answers: { ...own.answers, fotos: [file(mine), file(theirs)] },
    });
    expect(status).toBe(201);
    const saved = JSON.stringify(stored()[0].data);
    expect(saved).toContain(mine);
    expect(saved).not.toContain(theirs);
  });
});

describe("numbers", () => {
  it("are counted per day, without anything about the visitor", async () => {
    const { page, visit: token } = await visit();
    const first = page.definition.pages[0].key;
    await post("count", { visit: token, what: "opened" });
    await post("count", { visit: token, what: "shown", page: first });
    await post("count", { visit: token, what: "shown", page: "erfunden" });
    const [day] = Array.from(db.of("QuestionnaireDay").values());
    expect(day).toMatchObject({ opened: 1, shown: { [first]: 1 } });
    expect(JSON.stringify(day)).not.toMatch(/203\.0|erfunden|session/);
  });
});
