"use client";

import type { FormLanguage } from "@com.synergy/frontend-backend-dashboard/forms/texts";
import type { PvServer } from "./pvServer";

/** The PV-Konfigurator as one question. */
export const PvField = (_: {
  configurator: string;
  value: unknown;
  onChange: (value: unknown) => void;
  language: FormLanguage;
  server: PvServer;
}) => null;

export default PvField;
