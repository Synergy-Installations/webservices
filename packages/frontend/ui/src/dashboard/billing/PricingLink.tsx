"use client";

import { linkClasses } from "../shared/page/classes";
import { useIsApp } from "./inApp";

/** Address of the page with the prices on the website. */
export const PRICING_PATH = "/preise";

/**
 * The only link of the dashboard to the prices. Not in the apps: the shops
 * do not allow a hint at where to buy. `isThere` comes from the server, as
 * the page needs a plan with a price besides its switch.
 */
export const PricingLink = ({ isThere }: { isThere: boolean }) =>
  useIsApp() || !isThere ? null : (
    <a
      href={`/at-AT${PRICING_PATH}`}
      target="_blank"
      rel="noopener noreferrer"
      className={linkClasses}
    >
      Pakete und Preise ansehen
      <span className="sr-only"> (neuer Tab)</span>
    </a>
  );

export default PricingLink;
