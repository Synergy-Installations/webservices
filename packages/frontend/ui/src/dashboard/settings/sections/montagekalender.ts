import { lazy } from "react";
import type { Section } from "../../shared/sections/section";

export const montagekalender: Section = {
  key: "montagekalender",
  name: "Montagekalender",
  description: "Danach schlägt der Montagekalender Termine vor.",
  allowed: ({ isAdmin }) => isAdmin,
  Content: lazy(() => import("../MontageRulesForm")),
};
