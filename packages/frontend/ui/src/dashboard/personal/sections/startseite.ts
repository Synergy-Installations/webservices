import { lazy } from "react";
import type { Section } from "../../shared/sections/section";

export const startseite: Section = {
  key: "startseite",
  name: "Startseite",
  description: "Was auf Ihrer Startseite steht und in welcher Reihenfolge.",
  allowed: () => true,
  feature: "menuEditor",
  Content: lazy(() => import("../../builder/OwnHomeEditor")),
};
