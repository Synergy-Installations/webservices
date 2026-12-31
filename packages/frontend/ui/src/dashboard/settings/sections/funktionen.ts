import { lazy } from "react";
import type { Section } from "../../shared/sections/section";

export const funktionen: Section = {
  key: "funktionen",
  name: "Funktionen",
  description: "Hier schalten Sie Funktionen ein und aus.",
  allowed: ({ isAdmin }) => isAdmin,
  Content: lazy(() => import("../FeatureSettings")),
};
