import { lazy } from "react";
import type { Section } from "../../shared/sections/section";

export const leistungen: Section = {
  key: "leistungen",
  name: "Leistungen",
  description: "Was Ihre Firma anbietet und was dazugehört.",
  allowed: ({ isAdmin }) => isAdmin,
  feature: "services",
  Content: lazy(() => import("../../services/ServicesEditor")),
};
