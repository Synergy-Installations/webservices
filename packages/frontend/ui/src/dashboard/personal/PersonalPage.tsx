"use client";

import { SectionPages } from "../shared/sections/SectionPages";
import { PERSONAL_SECTIONS } from "./sections";

/** „Persönliche Einstellungen“: what a person sets only for themselves. */
export const PersonalPage = ({ children }: { children?: React.ReactNode }) => (
  <SectionPages
    title="Persönliche Einstellungen"
    base="/dashboard/ich"
    sections={PERSONAL_SECTIONS}
    nobody="Hier gibt es noch nichts einzustellen."
  >
    {children}
  </SectionPages>
);

export default PersonalPage;
