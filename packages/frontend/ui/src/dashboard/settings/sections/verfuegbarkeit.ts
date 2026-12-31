import { lazy } from "react";
import type { Section } from "../../shared/sections/section";

export const verfuegbarkeit: Section = {
  key: "verfuegbarkeit",
  name: "Verfügbarkeit",
  description:
    "Wann Ihre Leute Zeit haben, Befugnis, Versicherung und Kurse, und was Ihre Auftraggeber davon sehen.",
  // Also without the function of one's own: whoever does jobs needs it.
  allowed: ({ isAdmin, hasJobs }) => isAdmin && hasJobs,
  Content: lazy(() => import("../../portal/crew/AvailabilitySettings")),
};
