import { lazy } from "react";
import type { Section } from "../../shared/sections/section";

export const daten: Section = {
  key: "daten",
  name: "Daten",
  description: "Nehmen Sie alle Daten Ihrer Firma mit.",
  allowed: ({ isAdmin }) => isAdmin,
  oneOf: ["dataExport"],
  Content: lazy(() => import("../data/DataSettings")),
};
