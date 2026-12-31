import { lazy } from "react";
import type { Section } from "../../shared/sections/section";

export const menue: Section = {
  key: "menue",
  name: "Menü und Startseite",
  description: "Was im Menü und auf der Startseite steht und wer es sieht.",
  allowed: ({ isAdmin }) => isAdmin,
  feature: "menuEditor",
  Content: lazy(() => import("../../builder/MenuEditor")),
};
