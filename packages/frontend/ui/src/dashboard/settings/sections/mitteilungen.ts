import { lazy } from "react";
import type { Section } from "../../shared/sections/section";

export const mitteilungen: Section = {
  key: "mitteilungen",
  name: "Mitteilungen",
  description: "Worüber Ihre Leute von Anfang an Bescheid bekommen.",
  allowed: ({ isAdmin }) => isAdmin,
  feature: "notificationCenter",
  Content: lazy(() => import("../../daily/NoticeStandards")),
};
