/**
 * Whole pages in English, with the real store and the answers of the server
 * in it: no German word of ours may be left. language.test.ts checks the
 * texts one by one, this one what comes out of them together.
 */
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Provider } from "react-redux";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { billingApi } from "@com.synergy/frontend-backend-dashboard/api/billing";
import { pricesApi } from "@com.synergy/frontend-backend-dashboard/api/prices";
import { settingsApi } from "@com.synergy/frontend-backend-dashboard/api/settings";
import { meApi } from "@com.synergy/frontend-backend-dashboard/meApi";
import { EMPTY_VALUES } from "@com.synergy/frontend-backend-dashboard/offers/calculationValues";
import {
  FEATURE_KEYS,
  resolveFeatures,
} from "@com.synergy/frontend-backend-dashboard/platform/features";
import { makeStore } from "@com.synergy/frontend-backend-dashboard/store";
import SubscriptionSection from "@com.synergy/frontend-ui/billing/SubscriptionSection";
import HelpPage from "@com.synergy/frontend-ui/daily/HelpPage";
import ValuesPage from "@com.synergy/frontend-ui/partners/ValuesPage";
import FeatureSettings from "@com.synergy/frontend-ui/settings/FeatureSettings";
import MontageRulesForm from "@com.synergy/frontend-ui/settings/MontageRulesForm";
import { DEFAULT_MONTAGE_CONFIG } from "@com.synergy/frontend-backend-dashboard/montageConfig";
import { EnglishWords } from "@com.synergy/frontend-ui/language/EnglishWords";
import { germanWords } from "../../__tests__/catalogue";
import { subscriptionPage } from "./subscriptionPage";

vi.mock("@com.synergy/frontend-shared-internationalization/routing", () => ({
  Link: ({ children }: { children: unknown }) =>
    createElement("a", null, children as string),
  useRouter: () => ({}),
  usePathname: () => "/dashboard",
}));

const store = makeStore();
const words = germanWords();

const states = resolveFeatures(
  Object.fromEntries(FEATURE_KEYS.map((key) => [key, { on: true }]))
);
/** What people wrote stays as it is: here in names that are in no catalogue. */
const inNeutralWords = <T>(data: T): T =>
  JSON.parse(
    JSON.stringify(data)
      .replace(/Mittel(, Jänner)?/g, "Xyz")
      .replace(/Alles Wichtige/g, "Xyz")
      .replace(/beispiel/gi, "xyz")
  );
const put = (action: unknown) => store.dispatch(action as any);

beforeAll(async () => {
  await put(
    meApi.util.upsertQueryData("getMe", undefined, {
      success: true,
      data: {
        userId: "clerk_eva",
        dbUserId: "1".repeat(24),
        role: "admin",
        isAdmin: true,
        isMontageAdmin: true,
        accessRights: ["all:*"],
        company: {
          id: "synergie",
          name: "Example Ltd",
          kind: "operator",
          state: "active",
        },
        companies: [],
        mayChooseCompany: false,
        montageTeam: null,
        application: null,
        features: Object.fromEntries(
          FEATURE_KEYS.map((key) => [key, states[key].config])
        ),
      } as any,
    })
  );
  await put(
    settingsApi.util.upsertQueryData("getFeatureSettings", undefined, {
      success: true,
      data: states,
    } as any)
  );
  await put(
    settingsApi.util.upsertQueryData("getMontageSettings", undefined, {
      success: true,
      data: {
        value: DEFAULT_MONTAGE_CONFIG,
        standard: DEFAULT_MONTAGE_CONFIG,
      },
    } as any)
  );
  await put(
    pricesApi.util.upsertQueryData("getCalculationValues", undefined, {
      success: true,
      data: EMPTY_VALUES,
    } as any)
  );
  await put(
    billingApi.util.upsertQueryData("getSubscription", undefined, {
      success: true,
      data: inNeutralWords(subscriptionPage),
    } as any)
  );
});

const wordsOn = (page: ComponentType): string[] => {
  const html = renderToStaticMarkup(
    createElement(
      Provider,
      { store } as any,
      createElement(EnglishWords, null, createElement(page))
    )
  );
  // What is read out counts too.
  const labels = Array.from(
    html.matchAll(/(?:aria-label|placeholder|title|alt)="([^"]*)"/g),
    (match) => match[1]
  );
  return (
    `${html.replace(/<[^>]+>/g, " ")} ${labels.join(" ")}`
      .replace(/&[a-z#0-9]+;/g, " ")
      .match(/[A-Za-zÄÖÜäöüß]{3,}/g) ?? []
  );
};

describe("pages in English", () => {
  it.each([
    ["Abo", SubscriptionSection],
    ["Hilfe", HelpPage],
    ["Kalkulationswerte", ValuesPage],
    ["Funktionen", FeatureSettings],
    ["Montageregeln", MontageRulesForm],
  ] as [string, ComponentType][])("%s has no German left", (_name, page) => {
    const shown = wordsOn(page);
    expect(shown.length).toBeGreaterThan(50);
    expect(
      Array.from(new Set(shown.filter((word) => words.has(word))))
    ).toEqual([]);
  });
});
