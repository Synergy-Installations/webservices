import { lazy } from "react";
import type { Section } from "../../shared/sections/section";

export const mitteilungen: Section = {
  key: "mitteilungen",
  name: "Mitteilungen",
  description: "Worüber und wie Sie Bescheid bekommen.",
  allowed: () => true,
  feature: "notificationCenter",
  Content: lazy(() => import("../../daily/OwnNotices")),
};
