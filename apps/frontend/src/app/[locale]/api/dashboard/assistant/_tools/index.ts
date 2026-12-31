import type { OrderRole } from "@com.synergy/frontend-backend-dashboard/access";
import type { ProposalDraft } from "@com.synergy/frontend-backend-dashboard/assistant/proposals";
import {
  type AssistantTool,
  ToolError,
} from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import { NOT_ALLOWED, type ToolContext } from "../_context";
import { whereItBelongs } from "../_elsewhere";
import { listAppointments, listFreeDays } from "./appointments";
import {
  answerBooking,
  cancelBookingCard,
  chooseDay,
  confirmBooking,
  exchangeTeam,
  moveBooking,
  planBooking,
} from "./bookingCards";
import { draftOffer, draftPaperCard } from "./draftCards";
import { listFiles, readFiles } from "./files";
import { writeMessage } from "./messageCards";
import { readMessages } from "./messages";
import {
  readClosing,
  readMaterial,
  readOffers,
  readPapersTool,
  readWork,
} from "./order";
import { listPeople, readHistory } from "./people";
import { chooseSubmit, listWaiting, sortFiles } from "./sortFiles";
import { addTasks, changeTask, moveStep, planStep } from "./stepCards";
import { listOwnSteps, listSteps } from "./steps";
import { changeDetails, createProject } from "./submitCards";
import { findSubmits, submitOverview } from "./submits";
import { addExtraService, addMaterial, addWorkTime } from "./workCards";

export type DashboardTool = AssistantTool<ToolContext>;

const EVERYONE: OrderRole[] = ["office", "crew", "customer", "guest"];
const TEAM: OrderRole[] = ["office", "crew"];
const INSIDE: OrderRole[] = ["office", "crew", "guest"];
const OFFICE: OrderRole[] = ["office"];

/**
 * What each side may ask for. That only keeps Claude from trying in vain: the
 * routes behind the tools check every call again.
 */
export const TOOLS: readonly { tool: DashboardTool; roles: OrderRole[] }[] = [
  { tool: findSubmits, roles: EVERYONE },
  { tool: submitOverview, roles: EVERYONE },
  { tool: readMessages, roles: EVERYONE },
  { tool: listSteps, roles: EVERYONE },
  { tool: listOwnSteps, roles: INSIDE },
  { tool: listAppointments, roles: EVERYONE },
  { tool: listFreeDays, roles: ["office", "crew", "customer"] },
  { tool: listFiles, roles: EVERYONE },
  { tool: readFiles, roles: EVERYONE },
  { tool: listWaiting, roles: EVERYONE },
  { tool: chooseSubmit, roles: EVERYONE },
  { tool: readOffers, roles: ["office", "customer"] },
  { tool: readMaterial, roles: TEAM },
  { tool: readWork, roles: ["office", "crew", "customer"] },
  { tool: readPapersTool, roles: TEAM },
  { tool: readClosing, roles: ["office", "customer"] },
  { tool: listPeople, roles: EVERYONE },
  { tool: readHistory, roles: OFFICE },

  { tool: writeMessage, roles: EVERYONE },
  { tool: sortFiles, roles: EVERYONE },
  { tool: moveStep, roles: OFFICE },
  { tool: addTasks, roles: INSIDE },
  { tool: changeTask, roles: INSIDE },
  { tool: planStep, roles: INSIDE },
  { tool: addWorkTime, roles: TEAM },
  { tool: addExtraService, roles: TEAM },
  { tool: addMaterial, roles: OFFICE },
  { tool: changeDetails, roles: OFFICE },
  { tool: createProject, roles: OFFICE },
  { tool: draftOffer, roles: OFFICE },
  { tool: draftPaperCard, roles: OFFICE },
  { tool: planBooking, roles: TEAM },
  { tool: moveBooking, roles: OFFICE },
  { tool: cancelBookingCard, roles: TEAM },
  { tool: confirmBooking, roles: OFFICE },
  { tool: answerBooking, roles: TEAM },
  { tool: exchangeTeam, roles: OFFICE },
  { tool: chooseDay, roles: ["customer"] },
];

const mayUse = (name: string, role: OrderRole): boolean =>
  TOOLS.some(({ tool, roles }) => tool.name === name && roles.includes(role));

/**
 * A tool that is asked about a project of another company runs there, with
 * what the person may do there (_elsewhere.ts).
 */
const whereAsked = (tool: DashboardTool): DashboardTool => {
  const run = async (input: any, context: ToolContext) => {
    if (typeof input?.anfrage !== "string") return tool.run(input, context);
    return whereItBelongs(context, input.anfrage, async (there, company) => {
      if (!mayUse(tool.name, there.role)) throw new ToolError(NOT_ALLOWED);
      const answer = await tool.run(input, there);
      return company && tool.kind === "propose"
        ? [answer as ProposalDraft | ProposalDraft[]].flat().map((draft) => ({
            ...draft,
            lines: [{ label: "Firma", value: company.name }, ...draft.lines],
          }))
        : answer;
    });
  };
  return { ...tool, run } as DashboardTool;
};

export const toolsFor = (role: OrderRole): DashboardTool[] =>
  TOOLS.filter(({ roles }) => roles.includes(role)).map(({ tool }) =>
    whereAsked(tool)
  );
