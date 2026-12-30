import { useLocale, useTranslations } from "next-intl";
import { useMemo } from "react";
import {
  type AdviserFormats,
  adviserFormats,
  type Translate,
} from "@com.synergy/frontend-backend-dashboard/adviser/summary";

/** Section of the messages with all texts of the Berater. */
export const ADVISER_TEXTS = "LandingPage.Adviser";

export const useAdviserTexts = (): Translate =>
  useTranslations(ADVISER_TEXTS) as Translate;

export function useAdviserFormats(): AdviserFormats {
  const locale = useLocale();
  return useMemo(() => adviserFormats(locale), [locale]);
}
