import { lazy } from "react";
import type { Section } from "../../shared/sections/section";

export const firma: Section = {
  key: "firma",
  name: "Firmendaten",
  description:
    "Steht im Kopf und in der Fußzeile von Angeboten und anderen PDFs.",
  allowed: ({ isAdmin }) => isAdmin,
  Content: lazy(() => import("../CompanyForm")),
};
