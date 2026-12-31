import type { Section } from "../../shared/sections/section";

export const fragebogen: Section = {
  key: "fragebogen",
  name: "Fragebögen",
  description: "Auf welchen Websites Ihre Fragebögen stehen dürfen.",
  allowed: ({ isAdmin }) => isAdmin,
  feature: "questionnaires",
};
