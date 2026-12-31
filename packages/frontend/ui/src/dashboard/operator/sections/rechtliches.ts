import { lazy } from "react";
import { isOperatorAdmin } from "@com.synergy/frontend-backend-dashboard/access";
import type { Section } from "../../shared/sections/section";

export const rechtliches: Section = {
  key: "rechtliches",
  name: "Rechtliches",
  description: "AGB, Datenschutz und wer welcher Fassung zugestimmt hat.",
  allowed: isOperatorAdmin,
  feature: "legalDocuments",
  Content: lazy(() => import("../legal/OperatorLegal")),
};
