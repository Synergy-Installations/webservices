"use client";

import { linkClasses } from "../shared/page/classes";
import { useIsApp } from "./inApp";
import { useT } from "../shared/language/useT";

/** Address of the page with the prices on the website. */
export const PRICING_PATH = "/preise";

/**
 * The only link of the dashboard to the prices. Not in the apps: the shops
 * do not allow a hint at where to buy. `isThere` comes from the server, as
 * the page needs a plan with a price besides its switch.
 */
export const PricingLink = ({ isThere }: { isThere: boolean }) => {
  const t = useT();
  return useIsApp() || !isThere ? null : (
    <a
      href={`/at-AT${PRICING_PATH}`}
      target="_blank"
      rel="noopener noreferrer"
      className={linkClasses}
    >
      {t("Pakete und Preise ansehen")}
      <span className="sr-only"> {t("(neuer Tab)")}</span>
    </a>
  );
};

export default PricingLink;
