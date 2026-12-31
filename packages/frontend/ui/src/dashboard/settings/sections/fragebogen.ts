import { lazy } from "react";
import type { Section } from "../../shared/sections/section";

export const fragebogen: Section = {
  key: "fragebogen",
  name: "Fragebögen",
  description: "Ihre Datenschutzseite und auf welchen Websites sie stehen.",
  allowed: ({ isAdmin }) => isAdmin,
  feature: "questionnaires",
  Content: lazy(() => import("../../forms/FormSettings")),
};
