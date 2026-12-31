"use client";

import { createContext, useContext } from "react";
import type { ShownPvOptions } from "@com.synergy/frontend-backend-dashboard/pvConfigurator/options";
import type {
  PvCountry,
  PvPlan,
} from "@com.synergy/frontend-backend-dashboard/pvPlan";
import type { PvGuidePrices } from "@com.synergy/frontend-backend-dashboard/pvPrices";

/**
 * What is different where the PV-Konfigurator stands. On synergie.cc nothing
 * is set and it is as it always was; in the questionnaire of a company its
 * modules, prices and texts come from here.
 */
export interface PvSetup {
  /** Null: the standard one. */
  options: ShownPvOptions | null;
  askPrices: (plan: PvPlan, signal: AbortSignal) => Promise<PvGuidePrices>;
  /** Everything below each other, however wide the window is. */
  isNarrow: boolean;
  /** Another step is shown: for a website that shows us in a frame. */
  onShow?: (step: HTMLElement) => void;
}

async function askWebsite(
  plan: PvPlan,
  signal: AbortSignal
): Promise<PvGuidePrices> {
  const response = await fetch("/api/pv-konfigurator/richtwert", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(plan),
    signal,
  });
  if (!response.ok) throw new Error(String(response.status));
  return (await response.json()) as PvGuidePrices;
}

const SetupContext = createContext<PvSetup>({
  options: null,
  askPrices: askWebsite,
  isNarrow: false,
});

export const PvSetupProvider = SetupContext.Provider;

export const usePvSetup = (): PvSetup => useContext(SetupContext);

/** The aerial photo and the search by postal code know Austria only. */
export const hasMap = (plan: Pick<PvPlan, "own">): boolean =>
  !plan.own || plan.own.country === "AT";

/** „Deutschland“ or „Germany“, from the browser. */
export const countryName = (country: PvCountry, locale: string): string =>
  // Our „at-AT“ is no language the browser knows.
  new Intl.DisplayNames([locale.startsWith("en") ? "en" : "de"], {
    type: "region",
  }).of(country) ?? country;
