import { lazy } from "react";
import type { Section } from "../../shared/sections/section";

export const texte: Section = {
  key: "texte",
  name: "Texte",
  description: "Was in E-Mails, Angeboten, Rechnungen und Protokollen steht.",
  allowed: ({ isAdmin }) => isAdmin,
  feature: "mailTexts",
  Content: lazy(() => import("../../builder/TextsEditor")),
};
