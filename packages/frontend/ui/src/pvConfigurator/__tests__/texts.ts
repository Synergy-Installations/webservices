import { createTranslator } from "next-intl";
import german from "../../../../shared/internationalization/messages/at-AT.json";
import english from "../../../../shared/internationalization/messages/en.json";
import type { Translate } from "@com.synergy/frontend-backend-dashboard/pvSummary";

/** The real texts of the website, so a missing one fails the test. */
export const textsIn = (locale: "at-AT" | "en"): Translate =>
  createTranslator({
    locale,
    messages: (locale === "en" ? english : german) as Record<string, any>,
    namespace: "LandingPage.PvConfigurator",
    onError: (error) => {
      throw error;
    },
  }) as Translate;
