import { lazy } from "react";
import { isOperatorAdmin } from "@com.synergy/frontend-backend-dashboard/access";
import type { Section } from "../../shared/sections/section";

export const standards: Section = {
  key: "standards",
  name: "Standards",
  description: "Womit neue Firmen anfangen und was sie nicht ändern können.",
  allowed: isOperatorAdmin,
  feature: "companies",
  Content: lazy(() => import("../../builder/StandardsEditor")),
};
