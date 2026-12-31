import { lazy } from "react";
import { isOperatorAdmin } from "@com.synergy/frontend-backend-dashboard/access";
import type { Section } from "../../shared/sections/section";

export const neuigkeiten: Section = {
  key: "neuigkeiten",
  name: "Neuigkeiten",
  description: "Was unter „Was ist neu“ steht, für alle Firmen.",
  allowed: isOperatorAdmin,
  feature: "news",
  Content: lazy(() => import("../help/NewsEditor")),
};
