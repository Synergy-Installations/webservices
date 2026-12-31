import { lazy } from "react";
import { isOperatorAdmin } from "@com.synergy/frontend-backend-dashboard/access";
import type { Section } from "../../shared/sections/section";

export const hilfe: Section = {
  key: "hilfe",
  name: "Hilfe",
  description: "Fragen und Wünsche der Firmen.",
  allowed: isOperatorAdmin,
  feature: "helpRequests",
  Content: lazy(() => import("../help/HelpInbox")),
};
