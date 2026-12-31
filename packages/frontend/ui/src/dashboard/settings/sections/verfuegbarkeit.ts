import type { Section } from "../../shared/sections/section";

export const verfuegbarkeit: Section = {
  key: "verfuegbarkeit",
  name: "Verfügbarkeit",
  description: "Wann Ihre Teams Zeit haben und was andere Firmen davon sehen.",
  allowed: ({ isAdmin }) => isAdmin,
  feature: "guestCompanies",
};
