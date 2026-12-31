import { lazy } from "react";
import type { Section } from "../../shared/sections/section";

export const abo: Section = {
  key: "abo",
  name: "Abo",
  description: "Ihr Paket, Ihre Rechnungen und was davon verbraucht ist.",
  allowed: ({ isAdmin, isOperator }) => isAdmin && !isOperator,
  feature: "subscriptions",
  Content: lazy(() => import("../../billing/SubscriptionSection")),
};
