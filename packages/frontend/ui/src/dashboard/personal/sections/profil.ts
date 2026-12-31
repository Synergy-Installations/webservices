import { lazy } from "react";
import type { Section } from "../../shared/sections/section";

export const profil: Section = {
  key: "profil",
  name: "Name, Telefon und Bild",
  description: "Wie andere Sie im Dashboard sehen und erreichen.",
  allowed: () => true,
  feature: "personalProfile",
  Content: lazy(() => import("../ProfileForm")),
};
