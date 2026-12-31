import { lazy } from "react";
import type { Section } from "../../shared/sections/section";

export const daten: Section = {
  key: "daten",
  name: "Daten",
  description: "Alle Daten Ihrer Firma mitnehmen, oder die Firma schließen.",
  allowed: ({ isAdmin }) => isAdmin,
  oneOf: ["dataExport", "companyClosing"],
  Content: lazy(() => import("../data/DataSettings")),
};
