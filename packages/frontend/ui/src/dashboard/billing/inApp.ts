import { useState } from "react";

/**
 * In the apps from the shops of Apple and Google there may be no prices, no
 * way to buy and no hint where to do that instead: only which plan runs and
 * what is used of it. The apps set this before the page loads.
 */
export const useIsApp = (): boolean =>
  useState(
    () => typeof window !== "undefined" && "__SYNERGIE_APP__" in window
  )[0];
