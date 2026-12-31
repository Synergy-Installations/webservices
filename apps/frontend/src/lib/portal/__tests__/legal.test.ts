import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  all,
  as,
  call,
  DACH,
  HOLZ,
  inCompany,
  mails,
  openWorld,
  OPERATOR,
  put,
  resetWorld,
  setState,
  switchOn,
} from "./world";

vi.hoisted(() => {
  process.env.MONGODB_URI = "mongodb://not-used.invalid/test";
});
vi.mock("@clerk/nextjs/server", async () => (await import("./world")).clerk);
vi.mock(
  "@com.synergy/frontend-backend-dashboard/sendDashboardMail",
  async () => (await import("./world")).mailbox
);
vi.mock(
  "../../../../../../packages/frontend/backend/dashboard/src/helper/api/email/sendDashboardMail",
  async () => (await import("./world")).mailbox
);
vi.setConfig({ testTimeout: 30_000 });

const load = async () => ({
  me: await import("../../../app/[locale]/api/dashboard/me/route"),
  operator:
    await import("../../../app/[locale]/api/dashboard/operator/legal/route"),
  operatorText:
    await import("../../../app/[locale]/api/dashboard/operator/legal/[textId]/route"),
  own: await import("../../../app/[locale]/api/dashboard/settings/legal/route"),
  features:
    await import("../../../app/[locale]/api/dashboard/settings/features/route"),
  signUp:
    await import("../../../app/[locale]/api/dashboard/company-sign-up/route"),
  pdf: await import("../../../app/[locale]/api/legal/[textId]/route"),
  store:
    await import("@com.synergy/frontend-backend-dashboard/companies/legalStore"),
});
let route: Awaited<ReturnType<typeof load>>;
beforeAll(async () => {
  await openWorld();
  route = await load();
}, 90_000);
beforeEach(async () => {
  await resetWorld();
  route.store.clearLegalCache();
  await switchOn(OPERATOR, {
    companies: {},
    companySignUp: {},
    legalDocuments: {},
  });
});

const publish = async (over: object = {}) => {
  as("olga");
  const answer = await call(
    route.operator,
    {},
    {
      body: {
        kind: "terms",
        label: "Fassung 1",
        validFrom: "2027-01-01",
        text: "Es gilt.",
        ...over,
      },
    }
  );
  return answer;
};
const textIds = () => all("LegalText").map(({ _id }) => String(_id));
const consents = (company: string) =>
  all("LegalConsent").filter(
    ({ tenantId, acceptedAt }) => tenantId === company && acceptedAt
  );

describe("the operator publishes", () => {
  it("a version, and the admins of every open company hear about it once", async () => {
    setState(DACH, "closed");
    expect((await publish()).status).toBe(201);
    expect(mails.map(({ to }) => to).sort()).toEqual([
      "hanna@example.com",
      "zita@example.com",
    ]);
    expect(mails[0].text).toContain("/dashboard/einstellungen/rechtliches");
    expect(await inCompany(OPERATOR, () => route.store.tellCompanies())).toBe(
      0
    );
    expect(mails).toHaveLength(2);
    // The privacy notice is only there to read.
    await publish({ kind: "privacy" });
    expect(mails).toHaveLength(2);
    expect(
      all("AuditLog").filter(({ entityType }) => entityType === "legalText")
    ).toHaveLength(2);
  });

  it("only as somebody of the operator, and only while it is switched on", async () => {
    as("hanna");
    expect((await call(route.operator)).status).toBe(403);
    expect((await call(route.operator, {}, { body: {} })).status).toBe(403);
    await switchOn(OPERATOR, { companies: {} });
    as("olga");
    expect((await call(route.operator)).status).toBe(404);
    as("hanna");
    expect((await call(route.own)).status).toBe(404);
  });

  it("can take a version back until somebody has accepted it", async () => {
    await publish();
    const [textId] = textIds();
    as("hanna");
    await call(route.own, {}, { body: { textIds: [textId] } });
    as("olga");
    const remove = (id: string) =>
      call(route.operatorText, { textId: id }, { method: "DELETE" });
    expect((await remove(textId)).status).toBe(409);
    await publish({ label: "Tippfehler" });
    const wrong = textIds().find((id) => id !== textId)!;
    expect((await remove(wrong)).status).toBe(200);
    expect(textIds()).toEqual([textId]);
    const { body } = await call(route.operator);
    expect(body.data.versions[0]).toMatchObject({
      isCurrent: true,
      accepted: [{ company: "Holz Muster" }],
      missing: ["Dach Muster", "Zaun Muster"],
    });
  });
});

describe("a company", () => {
  it("sees what counts, says yes, and that stays with name and time", async () => {
    await publish();
    await publish({ kind: "processing", label: "V1" });
    as("hanna");
    expect((await call(route.me)).body.data.hasToAccept).toBe(true);
    const before = (await call(route.own)).body.data;
    expect(
      before.texts.map(({ kind, consent }: any) => [kind, consent])
    ).toEqual([
      ["terms", null],
      ["processing", null],
    ]);
    // Both or nothing.
    const only = { body: { textIds: [before.texts[0].id] } };
    expect((await call(route.own, {}, only)).status).toBe(409);
    expect(consents(HOLZ)).toHaveLength(0);
    const { status, body } = await call(
      route.own,
      {},
      { body: { textIds: textIds() } }
    );
    expect(status).toBe(200);
    expect(body.data.texts[0].consent.by).toBe(
      "Hanna Muster (hanna@example.com)"
    );
    expect(consents(HOLZ)).toHaveLength(2);
    expect(consents(DACH)).toHaveLength(0);
    expect((await call(route.me)).body.data.hasToAccept).toBeUndefined();
    // Again changes nothing.
    const first = consents(HOLZ)[0].acceptedAt;
    await call(route.own, {}, { body: { textIds: textIds() } });
    expect(consents(HOLZ)[0].acceptedAt).toBe(first);
  });

  it("has to look at a newer version again and keeps the old yes", async () => {
    await publish();
    as("hanna");
    await call(route.own, {}, { body: { textIds: textIds() } });
    const [old] = textIds();
    // Published a moment later.
    all("LegalText")[0].publishedAt = new Date(Date.now() - 60_000);
    await publish({ label: "Fassung 2" });
    as("hanna");
    expect(
      (await call(route.own, {}, { body: { textIds: [old] } })).status
    ).toBe(409);
    const { data } = (await call(route.own)).body;
    expect(data.texts[0]).toMatchObject({ label: "Fassung 2", consent: null });
    expect(data.before).toMatchObject([{ textId: old, label: "Fassung 1" }]);
  });

  it("also when it can only read, but only by its own admins", async () => {
    await publish();
    setState(HOLZ, "readOnly");
    as("hugo");
    expect((await call(route.own)).status).toBe(403);
    expect(
      (await call(route.own, {}, { body: { textIds: textIds() } })).status
    ).toBe(403);
    as("hanna");
    expect(
      (await call(route.own, {}, { body: { textIds: textIds() } })).status
    ).toBe(200);
    // The operator wrote them and has nothing to accept.
    as("olga");
    expect((await call(route.own)).status).toBe(404);
    expect((await call(route.me)).body.data.hasToAccept).toBeUndefined();
  });

  it("agrees when it signs up", async () => {
    await publish();
    const form = {
      name: "Zimmerei Neu GmbH",
      kind: "subcontractor",
      street: "Musterweg 3",
      postalCode: "1010",
      city: "Musterstadt",
      uid: "",
    };
    as("karl");
    const { body } = await call(route.signUp);
    expect(body.data.terms).toMatchObject([
      {
        name: "AGB",
        label: "Fassung 1",
        url: "https://synergie.cc/at-AT/bedingungen/agb",
      },
    ]);
    const without = await call(route.signUp, {}, { body: form });
    expect(without.status).toBe(400);
    expect(without.body.fields.terms).toBeTruthy();
    expect(all("Company")).toHaveLength(3);
    const made = await call(
      route.signUp,
      {},
      { body: { ...form, textIds: textIds() } }
    );
    expect(made.status).toBe(201);
    expect(consents(made.body.data.id)).toHaveLength(1);
  });
});

describe("subscriptions", () => {
  it("cannot be switched on without terms and contract", async () => {
    const { legalProblems } = route.store;
    const { readFeatures, saveFeatures } =
      await import("@com.synergy/frontend-backend-dashboard/platform/featureStore");
    const problems = (values: object) =>
      inCompany(OPERATOR, async () =>
        legalProblems(await readFeatures(), values)
      );
    const on = { subscriptions: { on: true, config: {} } };
    expect((await problems(on)).subscriptions).toContain(
      "Allgemeine Geschäftsbedingungen und Vertrag zur Auftragsverarbeitung"
    );
    // Neither by bringing back an older state of the settings.
    await inCompany(OPERATOR, () => saveFeatures(on as never));
    expect((await inCompany(OPERATOR, readFeatures)).subscriptions.on).toBe(
      false
    );
    await publish();
    expect((await problems(on)).subscriptions).not.toContain("Geschäfts");
    await publish({ kind: "processing" });
    expect(await problems(on)).toEqual({});
    await inCompany(OPERATOR, () => saveFeatures(on as never));
    expect((await inCompany(OPERATOR, readFeatures)).subscriptions.on).toBe(
      true
    );
    // From now on the texts are needed.
    expect(
      Object.keys(await problems({ legalDocuments: { on: false } }))
    ).toEqual(["legalDocuments"]);
    as("olga");
    expect(
      (
        await call(
          route.operatorText,
          { textId: textIds()[0] },
          { method: "DELETE" }
        )
      ).status
    ).toBe(409);
  });
});

describe("the PDF", () => {
  it("is there for everybody, and nothing else is", async () => {
    await publish({
      text: "",
      pdf: {
        name: "AGB Jänner.pdf",
        base64: Buffer.from("%PDF-1.7 test").toString("base64"),
      },
    });
    const [textId] = textIds();
    as(null);
    const found = await call(route.pdf, { textId });
    expect(found).toEqual({ status: 200, body: "%PDF-1.7 test" });
    expect((await call(route.pdf, { textId: "x" })).status).toBe(404);
    expect((await call(route.pdf, { textId: put("Offer", {}) })).status).toBe(
      404
    );
    await switchOn(OPERATOR, { companies: {} });
    expect((await call(route.pdf, { textId })).status).toBe(404);
  });
});
