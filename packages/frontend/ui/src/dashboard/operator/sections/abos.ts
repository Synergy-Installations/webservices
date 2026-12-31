import { lazy } from "react";
import { isOperatorAdmin } from "@com.synergy/frontend-backend-dashboard/access";
import type { Section } from "../../shared/sections/section";

export const abos: Section = {
  key: "abos",
  name: "Abos",
  description: "Pakete, Preise und Gutscheine.",
  allowed: isOperatorAdmin,
  feature: "subscriptions",
  Content: lazy(() => import("../../billing/OperatorSubscriptions")),
};
