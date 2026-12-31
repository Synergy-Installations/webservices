import type { Section } from "../../shared/sections/section";

export const felder: Section = {
  key: "felder",
  name: "Eigene Felder",
  description: "Angaben, die es nur in Ihrer Firma gibt.",
  allowed: ({ isAdmin }) => isAdmin,
  feature: "ownFields",
};
