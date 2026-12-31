import { lazy } from "react";
import type { Section } from "../../shared/sections/section";

export const rechtliches: Section = {
  key: "rechtliches",
  name: "Rechtliches",
  description: "AGB, Datenschutz und was Ihre Firma angenommen hat.",
  allowed: ({ isAdmin, isOperator }) => isAdmin && !isOperator,
  feature: "legalDocuments",
  Content: lazy(() => import("../LegalSettings")),
};
