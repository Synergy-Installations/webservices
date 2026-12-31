import type { OrderRole } from "@com.synergy/frontend-backend-dashboard/access";
import { FEATURE_OF_ROLE } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/roles";
import { systemFor } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/system";
import type { DashboardAssistantFeature } from "@com.synergy/frontend-backend-dashboard/assistant/limits";
import type { Assistant } from "@com.synergy/frontend-backend-dashboard/assistant/run";
import type { ToolContext } from "./_context";
import { toolsFor } from "./_tools";

export type DashboardAssistant = Assistant<ToolContext> & {
  feature: DashboardAssistantFeature;
};

/** The assistant for one side of an Anfrage: own tone, own tools, own switch. */
export const assistantFor = (role: OrderRole): DashboardAssistant => ({
  feature: FEATURE_OF_ROLE[role],
  system: systemFor(role),
  tools: toolsFor(role),
  // Quick answers matter here; the work itself is done by the tools.
  effort: role === "office" ? "medium" : "low",
});
