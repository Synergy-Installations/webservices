import { lazy } from "react";
import type { Section } from "../../shared/sections/section";

export const personen: Section = {
  key: "personen",
  name: "Personen",
  description: "Wer in Ihrer Firma mitarbeitet und was die Person darf.",
  allowed: ({ isAdmin }) => isAdmin,
  feature: "companies",
  Content: lazy(() => import("../PeopleSettings")),
};
