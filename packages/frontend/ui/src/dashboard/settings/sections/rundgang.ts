import { lazy } from "react";
import type { Section } from "../../shared/sections/section";

export const rundgang: Section = {
  key: "rundgang",
  name: "Rundgang",
  description: "Was neue Leute beim ersten Anmelden gezeigt bekommen.",
  allowed: ({ isAdmin }) => isAdmin,
  feature: "tour",
  Content: lazy(() => import("../../tour/TourSettings")),
};
