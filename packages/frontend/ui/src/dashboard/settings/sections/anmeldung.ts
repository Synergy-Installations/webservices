import { lazy } from "react";
import type { Section } from "../../shared/sections/section";

export const anmeldung: Section = {
  key: "anmeldung",
  name: "Anmeldung",
  description:
    "Ihre Leute melden sich mit dem Konto an, das sie in der Firma schon haben.",
  allowed: ({ isAdmin, isOperator }) => isAdmin && !isOperator,
  feature: "singleSignOn",
  Content: lazy(() => import("../../portal/signIn/CompanySignIn")),
};
