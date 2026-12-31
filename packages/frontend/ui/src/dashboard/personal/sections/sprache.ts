import { lazy } from "react";
import type { Section } from "../../shared/sections/section";

export const sprache: Section = {
  key: "sprache",
  name: "Sprache",
  description: "In welcher Sprache Sie das Dashboard sehen.",
  allowed: () => true,
  feature: "personalProfile",
  Content: lazy(() => import("../LanguageForm")),
};
