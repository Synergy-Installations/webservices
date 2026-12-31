import { lazy } from "react";
import type { Section } from "../../shared/sections/section";

export const adressen: Section = {
  key: "adressen",
  name: "Adressen",
  description:
    "Unter welcher Internet-Adresse Ihre Leute und Kunden das Dashboard öffnen.",
  allowed: ({ isAdmin, isOperator }) => isAdmin && !isOperator,
  feature: "companyAddresses",
  Content: lazy(() => import("../AddressSettings")),
};
