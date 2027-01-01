import { lazy } from "react";
import type { Section } from "../../shared/sections/section";

export const importieren: Section = {
  key: "importieren",
  name: "Importieren",
  description:
    "Kunden, Projekte, Artikel und mehr aus Ihren Listen übernehmen, ohne sie abzutippen.",
  allowed: ({ isAdmin }) => isAdmin,
  feature: "dataImport",
  Content: lazy(() => import("../../imports/ImportSection")),
};
