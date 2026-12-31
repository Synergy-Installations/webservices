import type { Section } from "../../shared/sections/section";

export const anmeldung: Section = {
  key: "anmeldung",
  name: "Anmeldung",
  description:
    "Ihre Leute melden sich mit dem Konto an, das sie in der Firma schon haben.",
  allowed: ({ isAdmin }) => isAdmin,
  feature: "singleSignOn",
};
