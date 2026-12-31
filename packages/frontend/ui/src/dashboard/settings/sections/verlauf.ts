import type { Section } from "../../shared/sections/section";

export const verlauf: Section = {
  key: "verlauf",
  name: "Verlauf",
  description: "Frühere Fassungen Ihrer Einstellungen ansehen und zurückholen.",
  allowed: ({ isAdmin }) => isAdmin,
};
