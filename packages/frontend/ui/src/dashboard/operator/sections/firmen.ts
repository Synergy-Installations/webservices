import { lazy } from "react";
import { isOperatorAdmin } from "@com.synergy/frontend-backend-dashboard/access";
import type { Section } from "../../shared/sections/section";

export const firmen: Section = {
  key: "firmen",
  name: "Firmen",
  description: "Alle Firmen mit eigenem Bereich.",
  allowed: isOperatorAdmin,
  feature: "companies",
  Content: lazy(() => import("../CompanyList")),
};
