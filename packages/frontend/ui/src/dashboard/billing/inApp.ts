import { runsInApp } from "@com.synergy/frontend-backend-dashboard/billing/planHint";
import { useEffect, useState } from "react";

/**
 * In the apps from the shops of Apple and Google there may be no prices, no
 * way to buy and no hint where to do that instead: only which plan runs and
 * what is used of it. The apps set this before the page loads.
 */
export const useIsApp = (): boolean => useState(runsInApp)[0];

/**
 * The same for a page that the server already draws with prices, like the one
 * on the website: they go as soon as the page runs in an app. Links to it
 * (PricingLink) are not there at all.
 */
export function useIsAppAfterLoad(): boolean {
  const isApp = useIsApp();
  const [isLoaded, setIsLoaded] = useState(false);
  useEffect(() => setIsLoaded(true), []);
  return isLoaded && isApp;
}
