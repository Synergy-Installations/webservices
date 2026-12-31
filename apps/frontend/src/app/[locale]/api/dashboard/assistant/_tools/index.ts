import type { OrderRole } from "@com.synergy/frontend-backend-dashboard/access";
import type { AssistantTool } from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import type { ToolContext } from "../_context";
import { listAppointments, listFreeDays } from "./appointments";
import { listFiles, readFiles } from "./files";
import { readMessages } from "./messages";
import {
  readClosing,
  readMaterial,
  readOffers,
  readPapersTool,
  readWork,
} from "./order";
import { listPeople, readHistory } from "./people";
import { listOwnSteps, listSteps } from "./steps";
import { findSubmits, submitOverview } from "./submits";

export type DashboardTool = AssistantTool<ToolContext>;

const EVERYONE: OrderRole[] = ["office", "crew", "customer", "guest"];
const TEAM: OrderRole[] = ["office", "crew"];

/**
 * What each side may ask for. That only keeps Claude from trying in vain: the
 * routes behind the tools check every call again.
 */
export const TOOLS: readonly { tool: DashboardTool; roles: OrderRole[] }[] = [
  { tool: findSubmits, roles: EVERYONE },
  { tool: submitOverview, roles: EVERYONE },
  { tool: readMessages, roles: EVERYONE },
  { tool: listSteps, roles: EVERYONE },
  { tool: listOwnSteps, roles: ["office", "crew", "guest"] },
  { tool: listAppointments, roles: EVERYONE },
  { tool: listFreeDays, roles: ["office", "crew", "customer"] },
  { tool: listFiles, roles: EVERYONE },
  { tool: readFiles, roles: EVERYONE },
  { tool: readOffers, roles: ["office", "customer"] },
  { tool: readMaterial, roles: TEAM },
  { tool: readWork, roles: ["office", "crew", "customer"] },
  { tool: readPapersTool, roles: TEAM },
  { tool: readClosing, roles: ["office", "customer"] },
  { tool: listPeople, roles: EVERYONE },
  { tool: readHistory, roles: ["office"] },
];

export const toolsFor = (role: OrderRole): DashboardTool[] =>
  TOOLS.filter(({ roles }) => roles.includes(role)).map(({ tool }) => tool);
