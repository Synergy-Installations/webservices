"use client";

import type { ReactNode } from "react";
import { pageTexts } from "@com.synergy/frontend-backend-dashboard/language/en/pages";
import { translator } from "@com.synergy/frontend-backend-dashboard/language/translate";
import { type Words, WordsContext } from "./useT";

const ENGLISH: Words = { language: "en", t: translator(pageTexts) };

/** Only through `LanguageProvider`, which loads it for English pages. */
export const EnglishWords = ({ children }: { children: ReactNode }) => (
  <WordsContext.Provider value={ENGLISH}>{children}</WordsContext.Provider>
);

export default EnglishWords;
