import { lazy } from "react";
import { isOperatorAdmin } from "@com.synergy/frontend-backend-dashboard/access";
import type { Section } from "../../shared/sections/section";

export const umsatz: Section = {
  key: "umsatz",
  name: "Umsatz",
  description: "Was die Abos einbringen und welche Zahlungen offen sind.",
  allowed: isOperatorAdmin,
  feature: "subscriptions",
  Content: lazy(() => import("../../billing/RevenueSection")),
};
