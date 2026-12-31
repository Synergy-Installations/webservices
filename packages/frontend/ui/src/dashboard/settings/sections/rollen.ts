import { lazy } from "react";
import type { Section } from "../../shared/sections/section";

export const rollen: Section = {
  key: "rollen",
  name: "Rollen",
  description: "Legen Sie fest, was Büro, Montage und andere dürfen.",
  allowed: ({ isAdmin }) => isAdmin,
  feature: "ownRoles",
  Content: lazy(() => import("../../builder/RolesEditor")),
};
