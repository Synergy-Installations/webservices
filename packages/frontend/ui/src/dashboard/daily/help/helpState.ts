import type { HelpState } from "@com.synergy/frontend-backend-dashboard/companies/helpRules";

export const HELP_TONES = {
  open: "warning",
  answered: "success",
  closed: "neutral",
} as const satisfies Record<HelpState, string>;
