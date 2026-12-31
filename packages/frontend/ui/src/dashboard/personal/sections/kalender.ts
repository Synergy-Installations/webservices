import { lazy } from "react";
import type { Section } from "../../shared/sections/section";

export const kalender: Section = {
  key: "kalender",
  name: "Kalender-Link",
  description: "Ihre Termine im eigenen Kalender, zum Beispiel am Handy.",
  allowed: () => true,
  feature: "personalCalendar",
  Content: lazy(() => import("../CalendarLink")),
};
