"use client";

import { SectionPages } from "../shared/sections/SectionPages";
import { PERSONAL_SECTIONS } from "./sections";
import { useT } from "../shared/language/useT";

/** „Persönliche Einstellungen“: what a person sets only for themselves. */
export const PersonalPage = ({ children }: { children?: React.ReactNode }) => {
  const t = useT();
  return (
    <SectionPages
      title={t("Persönliche Einstellungen")}
      base="/dashboard/ich"
      sections={PERSONAL_SECTIONS}
      nobody={t("Hier gibt es noch nichts einzustellen.")}
    >
      {children}
    </SectionPages>
  );
};

export default PersonalPage;
