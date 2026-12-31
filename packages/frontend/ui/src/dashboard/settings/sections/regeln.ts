import { lazy } from "react";
import type { Section } from "../../shared/sections/section";

export const regeln: Section = {
  key: "regeln",
  name: "Regeln",
  description:
    "Wenn etwas passiert, erledigt das Dashboard den nächsten Schritt.",
  allowed: ({ isAdmin }) => isAdmin,
  feature: "automations",
  Content: lazy(() => import("../../builder/RulesEditor")),
};
