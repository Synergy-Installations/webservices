import { describe, expect, it } from "vitest";
import type { FeatureKey } from "@com.synergy/frontend-backend-dashboard/platform/features";
import { activeSubmitTab } from "../tabs/activeSubmitTab";
import {
  SUBMIT_TABS,
  SubmitTabViewer,
  visibleSubmitTabs,
} from "../tabs/submitTabs";

const OFFICE = { canSeePrices: true, isCustomer: false };
const CUSTOMER = { canSeePrices: false, isCustomer: true };
const CREW = { canSeePrices: false, isCustomer: false };
const extra = (viewer: SubmitTabViewer, ...on: FeatureKey[]) =>
  visibleSubmitTabs(viewer, (feature) => on.includes(feature))
    .filter(({ features }) => features)
    .map(({ label }) => label);

describe("visibleSubmitTabs", () => {
  it("shows only the known tabs while nothing is switched on", () => {
    expect(visibleSubmitTabs(OFFICE, () => false).map((t) => t.label)).toEqual([
      "Übersicht",
      "Schritte",
      "Nachrichten",
      "Dokumente",
      "Termin",
      "Personen",
    ]);
  });

  it("shows prices to the office and the customer only", () => {
    expect(extra(OFFICE, "offers")).toEqual(["Angebot"]);
    expect(extra(CREW, "offers", "offerAcceptOnline")).toEqual([]);
    expect(extra(CUSTOMER, "offerAcceptOnline")).toEqual(["Angebot"]);
    expect(extra(CUSTOMER)).toEqual([]);
  });

  it("shows material and papers with their functions", () => {
    expect(extra(CREW, "materialList", "workDocuments")).toEqual([
      "Material",
      "Unterlagen",
    ]);
    expect(extra(CUSTOMER, "handoverFolder")).toEqual(["Unterlagen"]);
  });

  it("marks every tab on its own page", () => {
    for (const { key, path } of SUBMIT_TABS) {
      expect(
        activeSubmitTab(`/at-AT/dashboard/submits/65a1b2c3d4e5${path}`)
      ).toEqual({ tab: key, isExact: true });
    }
  });
});
