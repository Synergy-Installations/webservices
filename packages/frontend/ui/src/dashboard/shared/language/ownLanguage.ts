"use client";

import { useCallback, useEffect } from "react";
import {
  usePathname,
  useRouter,
} from "@com.synergy/frontend-shared-internationalization/routing";
import { LOCALES } from "@com.synergy/frontend-backend-dashboard/language/languages";
import type { Language } from "@com.synergy/frontend-backend-dashboard/portal/personal";
import { useLanguage } from "./useT";

/** Until this tab is closed. */
const SETTLED = "synergie.languageSettled";

const isSettled = (): boolean => {
  try {
    return sessionStorage.getItem(SETTLED) !== null;
  } catch {
    // Without a store it could not be told apart: rather stay than run in
    // circles.
    return true;
  }
};

const settle = () => {
  try {
    sessionStorage.setItem(SETTLED, "1");
  } catch {
    // Then nobody is taken anywhere, see above.
  }
};

/** The same page in another language. */
export function useOpenInLanguage(): (language: Language) => void {
  const { replace } = useRouter();
  const path = usePathname();
  return useCallback(
    (language) => {
      settle();
      const { search, hash } = window.location;
      replace(`${path}${search}${hash}`, { locale: LOCALES[language] });
    },
    [path, replace]
  );
}

/**
 * Where to take a person who comes to a page, null to stay. Only once: after
 * that the address decides, and whoever opens the other language on purpose
 * stays there.
 */
export function languageToOpen(
  wanted: Language | undefined,
  shown: Language
): Language | null {
  if (!wanted || isSettled()) return null;
  settle();
  return wanted === shown ? null : wanted;
}

/** Takes a person once to the language that counts for them. */
export function useOwnLanguage(wanted: Language | undefined): void {
  const shown = useLanguage();
  const open = useOpenInLanguage();
  useEffect(() => {
    const language = languageToOpen(wanted, shown);
    if (language) open(language);
  }, [wanted, shown, open]);
}
