import { lazy } from "react";
import { isOperatorAdmin } from "@com.synergy/frontend-backend-dashboard/access";
import type { Section } from "../../shared/sections/section";

export const betrieb: Section = {
  key: "betrieb",
  name: "Betrieb",
  description: "Wo etwas nicht geklappt hat und was lange dauert.",
  allowed: isOperatorAdmin,
  feature: "operations",
  Content: lazy(() => import("../OperationsSection")),
};
