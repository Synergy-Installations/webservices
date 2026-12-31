import { lazy } from "react";
import type { Section } from "../../shared/sections/section";

export const zahlungen: Section = {
  key: "zahlungen",
  name: "Zahlungen",
  description: "Fristen und Texte für Erinnerungen an offene Rechnungen.",
  allowed: ({ isAdmin }) => isAdmin,
  feature: "paymentTracking",
  Content: lazy(() => import("../../closing/PaymentRules")),
};
