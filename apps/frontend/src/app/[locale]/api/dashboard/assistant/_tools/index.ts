import type { OrderRole } from "@com.synergy/frontend-backend-dashboard/access";
import type { AssistantTool } from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import type { ToolContext } from "../_context";

export type DashboardTool = AssistantTool<ToolContext>;

/** What each side may ask for; the routes behind the tools check it again. */
export const TOOLS: readonly { tool: DashboardTool; roles: OrderRole[] }[] = [];

export const toolsFor = (role: OrderRole): DashboardTool[] =>
  TOOLS.filter(({ roles }) => roles.includes(role)).map(({ tool }) => tool);
