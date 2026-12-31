"use client";

import dynamic from "next/dynamic";
import type { ReactNode } from "react";

// Its own part of the bundle: German pages never load the English texts.
// Rendered on the server too, so nobody sees German first.
const EnglishWords = dynamic(() => import("./EnglishWords"));

/** Around the whole dashboard: the language is the one of the address. */
export const LanguageProvider = ({
  locale,
  children,
}: {
  locale: string;
  children: ReactNode;
}) =>
  locale === "en" ? <EnglishWords>{children}</EnglishWords> : <>{children}</>;

export default LanguageProvider;
