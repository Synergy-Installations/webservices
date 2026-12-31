import { lazy } from "react";
import type { Section } from "../../shared/sections/section";

export const support: Section = {
  key: "support",
  name: "Zugang für Hilfe",
  description: "Lassen Sie SYNERGIE für ein paar Tage in Ihren Bereich.",
  allowed: ({ isAdmin, isOperator }) => isAdmin && !isOperator,
  feature: "supportAccess",
  Content: lazy(() => import("../SupportSettings")),
};
