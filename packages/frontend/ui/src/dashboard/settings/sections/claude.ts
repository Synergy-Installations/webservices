import { lazy } from "react";
import type { Section } from "../../shared/sections/section";

export const claude: Section = {
  key: "claude",
  name: "Claude",
  description: "Wie oft Claude gefragt wurde.",
  allowed: ({ isAdmin }) => isAdmin,
  Content: lazy(() => import("../ClaudeSettings")),
};
