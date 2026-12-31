import { lazy } from "react";
import type { Section } from "../../shared/sections/section";

export const konto: Section = {
  key: "konto",
  name: "Konto löschen",
  description: "Ihr Konto und Ihre persönlichen Angaben löschen.",
  allowed: () => true,
  feature: "accountDeletion",
  Content: lazy(() => import("../DeleteAccount")),
};
