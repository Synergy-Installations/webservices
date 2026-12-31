import { NextIntlClientProvider } from "next-intl";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  type Pricing,
  pricingOf,
} from "@com.synergy/frontend-backend-dashboard/billing/pricing";
import type { Plan } from "@com.synergy/frontend-backend-dashboard/billing/plans";
import german from "@com.synergy/frontend-shared-internationalization/messages/at-AT.json";
import english from "@com.synergy/frontend-shared-internationalization/messages/en.json";
import { PricingLink } from "@com.synergy/frontend-ui/billing/PricingLink";
import PricingPage from "@com.synergy/frontend-ui/billing/PricingPage";
import {
  as,
  call,
  HOLZ,
  inCompany,
  openWorld,
  OPERATOR,
  put,
  request,
  resetWorld,
  switchOn,
} from "./world";

vi.hoisted(() => {
  process.env.MONGODB_URI = "mongodb://not-used.invalid/test";
});
vi.mock("@clerk/nextjs/server", async () => (await import("./world")).clerk);
vi.setConfig({ testTimeout: 60_000 });

// Invented names and prices.
const PLAN = {
  name: "Klein",
  description: "Für den Anfang.",
  points: ["Alles Wichtige"],
  monthCents: 1_000,
  yearCents: 10_000,
  personMonthCents: 200,
  personYearCents: 2_000,
  trialDays: 30,
  limits: {
    users: 3,
    projects: 20,
    storage: 10,
    questionnaires: null,
    assistant: null,
    ownDomain: false,
    singleSignOn: false,
  },
  features: null,
  kinds: ["subcontractor", "business"],
  visible: true,
  order: 1,
  prices: [],
  retiredAt: null,
};

const load = async () => ({
  store:
    await import("@com.synergy/frontend-backend-dashboard/billing/pricingStore"),
  signUp:
    await import("../../../app/[locale]/api/dashboard/company-sign-up/route"),
  sitemap: await import("../../../app/sitemap.xml/route"),
});
let route: Awaited<ReturnType<typeof load>>;

beforeAll(async () => {
  await openWorld();
  route = await load();
}, 90_000);

const ON = {
  companies: {},
  subscriptions: {},
  companySignUp: { withoutPlanDays: 14 },
  pricingPage: {},
};
beforeEach(async () => {
  await resetWorld();
  await switchOn(OPERATOR, ON);
});
afterEach(() => vi.unstubAllGlobals());

const pricing = (company = OPERATOR) =>
  inCompany(company, () => route.store.loadPricing());
const sitemap = async () => {
  const get = route.sitemap.GET as (req: Request) => Promise<Response>;
  return (await get(request("sitemap.xml"))).text();
};

describe("the page „Preise“", () => {
  it("is there with its switch and a visible plan with a price", async () => {
    expect(await pricing()).toBeNull();
    put("Plan", { ...PLAN });
    expect(await pricing()).toMatchObject({
      canSignUp: true,
      daysWithoutPlan: 14,
      plans: [{ name: "Klein", monthCents: 1_000 }],
    });
    // Under the address of another company there are no prices of SYNERGIE.
    expect(await pricing(HOLZ)).toBeNull();
    await switchOn(OPERATOR, { companies: {}, subscriptions: {} });
    expect(await pricing()).toBeNull();
  });

  it("is in the sitemap and linked at the sign-up only then", async () => {
    as("karl");
    const linked = async () =>
      (await call(route.signUp, {}, { company: OPERATOR })).body.data.hasPrices;
    expect(await sitemap()).not.toContain("/preise");
    expect(await linked()).toBe(false);
    put("Plan", { ...PLAN });
    const xml = await sitemap();
    expect(xml).toContain("<loc>https://synergie.cc/at-AT/preise</loc>");
    expect(xml).toContain("<loc>https://synergie.cc/en/preise</loc>");
    expect(xml.match(/<\/urlset>/g)).toHaveLength(1);
    expect(await linked()).toBe(true);
  });
});

const asPlan = (over: Partial<Plan>): Plan =>
  ({ ...PLAN, id: over.name ?? "Klein", retired: false, ...over }) as Plan;
const PRICING = pricingOf(
  [
    asPlan({ features: [] }),
    asPlan({ name: "Groß", monthCents: 5_000, yearCents: null }),
  ],
  { canSignUp: true, daysWithoutPlan: 14 }
)!;
const draw = (locale: "at-AT" | "en", data: Pricing = PRICING) =>
  renderToStaticMarkup(
    createElement(
      NextIntlClientProvider,
      {
        locale,
        messages: locale === "en" ? english : german,
        timeZone: "Europe/Vienna",
        onError: (error: Error) => {
          throw error;
        },
      } as never,
      createElement(PricingPage, { pricing: data })
    )
  );

describe("what it says", () => {
  it("prices, what is in them, and where to go", () => {
    const html = draw("at-AT");
    for (const text of [
      "Klein",
      "Groß",
      "10,00 €",
      "50,00 €",
      "im Monat",
      "30 Tage kostenlos testen",
      "Alle Preise sind netto",
      "14 Tage geht es ohne",
      "Pakete im Vergleich",
      "ohne Grenze",
      "/dashboard/firma-anlegen",
      "Häufige Fragen",
      german.LandingPage.Pricing.questions[0].a,
    ]) {
      expect(html, text).toContain(text);
    }
    expect(html).not.toContain(german.LandingPage.Pricing.onlyGerman);
  });

  it("the same in English, names of the plans marked as German", () => {
    const html = draw("en");
    for (const text of [
      "€10.00",
      "per month",
      "Plans compared",
      "All prices are net",
      english.LandingPage.Pricing.onlyGerman,
    ]) {
      expect(html, text).toContain(text);
    }
    expect(html).toContain('lang="de"');
    expect(html).not.toContain("im Monat");
  });

  it("without signing up the button leads to the contact page", () => {
    const html = draw("at-AT", { ...PRICING, canSignUp: false });
    expect(html).not.toContain("firma-anlegen");
    expect(html).toContain("/kontakt");
    expect(html).not.toContain("geht es ohne");
  });

  it("both languages have the same texts", () => {
    const keys = (value: unknown): string[] =>
      value && typeof value === "object"
        ? Object.entries(value).flatMap(([key, inner]) =>
            keys(inner).map((rest) => `${key}.${rest}`)
          )
        : [""];
    expect(keys(english.LandingPage.Pricing).sort()).toEqual(
      keys(german.LandingPage.Pricing).sort()
    );
  });
});

describe("in the apps", () => {
  const link = (isThere: boolean) =>
    renderToStaticMarkup(createElement(PricingLink, { isThere }));

  it("nothing leads to the prices", () => {
    expect(link(true)).toContain("/at-AT/preise");
    expect(link(false)).toBe("");
    vi.stubGlobal("window", { __SYNERGIE_APP__: true });
    expect(link(true)).toBe("");
  });
});
