"use client";

import { createContext, useContext } from "react";
import type { Language } from "@com.synergy/frontend-backend-dashboard/portal/personal";
import {
  asWritten,
  type Translate,
} from "@com.synergy/frontend-backend-dashboard/language/translate";

export interface Words {
  language: Language;
  t: Translate;
}

/** German everywhere outside of `LanguageProvider`, also in tests. */
export const WordsContext = createContext<Words>({
  language: "de",
  t: asWritten,
});

/**
 * Texts in the language of the address:
 *
 *   const t = useT();
 *   <h1>{t("Meine Firma")}</h1>
 *   <p>{t(`Noch ${days} Tage`)}</p>
 *
 * Only for texts of ours, never for what people wrote (translate.ts). Each
 * new text needs its line in the catalogue (docs/dashboard-erweitern.md).
 */
export const useT = (): Translate => useContext(WordsContext).t;

export const useLanguage = (): Language => useContext(WordsContext).language;
