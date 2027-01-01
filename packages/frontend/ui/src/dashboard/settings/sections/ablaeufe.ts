import { lazy } from "react";
import type { Section } from "../../shared/sections/section";

export const ablaeufe: Section = {
  key: "ablaeufe",
  name: "Abläufe",
  description:
    "Was sich bei jedem Projekt wiederholt, läuft Schritt für Schritt von selbst.",
  allowed: ({ isAdmin }) => isAdmin,
  feature: "processes",
  Content: lazy(() => import("../../processes/ProcessesPage")),
};
