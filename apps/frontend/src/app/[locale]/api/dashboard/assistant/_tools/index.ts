import type { OrderRole } from "@com.synergy/frontend-backend-dashboard/access";
import {
  ASSISTANT_AREAS,
  type AssistantArea,
} from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/areas";
import type { ProposalDraft } from "@com.synergy/frontend-backend-dashboard/assistant/proposals";
import {
  areaTool,
  type AssistantTool,
  ToolError,
} from "@com.synergy/frontend-backend-dashboard/assistant/tool";
import { say } from "@com.synergy/frontend-backend-dashboard/language/serverLanguage";
import { changeChat, changeKeeping, readChats } from "../_areas/chats";
import { joinContacts, readContacts, saveContact } from "../_areas/contacts";
import {
  changeNotices,
  fillFields,
  readDaily,
  writeTask,
} from "../_areas/daily";
import {
  changeConfigurator,
  draftForm,
  publishForm,
  readForms,
} from "../_areas/forms";
import {
  answerIncoming,
  draftInvoice,
  enterPayment,
  handleInvoice,
  readMoney,
} from "../_areas/money";
import {
  askOperator,
  changePlan,
  draftAcceptance,
  readEvaluation,
  readHelp,
  readSignatures,
  readSubscription,
  sendSigned,
  settleCheck,
} from "../_areas/office";
import {
  changeImport,
  readImports,
  runImport,
  uploadLists,
} from "../_areas/imports";
import { answerCompany, readOperator } from "../_areas/operator";
import {
  answerJob,
  billJob,
  changeGuest,
  offerJob,
  readPartners,
  saveAvailability,
  saveQualification,
  sendPeople,
} from "../_areas/partners";
import {
  closeProject,
  handleOffer,
  releasePapers,
  showPart,
} from "../_areas/release";
import {
  changeProcess,
  readProcesses,
  steerProcess,
} from "../_areas/processes";
import { remove } from "../_areas/remove";
import {
  answerRequest,
  askFor,
  changeRequest,
  readRequests,
  readWaiting,
  remindMany,
} from "../_areas/requests";
import {
  changeCalendarRules,
  changeCompany,
  changeSetup,
  changeTemplate,
  readSetup,
  restoreSettings,
  switchFeature,
} from "../_areas/setup";
import { chooseServices, combineQuestionnaires } from "../_areas/services";
import {
  changeMember,
  changeRights,
  changeTeam,
  decideAccess,
  invitePerson,
  readStaff,
  removePerson,
} from "../_areas/staff";
import { showTour } from "../_areas/tour";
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
import { searchEverywhere } from "./everywhere";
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

interface Entry {
  tool: DashboardTool;
  roles: OrderRole[];
  /**
   * Claude gets it only with bereich_oeffnen. Without an area it is part of
   * every question and costs every time: only for what is needed daily.
   */
  area?: AssistantArea;
  /** Only for the administrators of the operator, at the operator. */
  operator?: true;
  /** Not in the apps: nothing is sold there. */
  notInApp?: true;
}

/** The tools of one area, for the sides that have it. */
const inArea = (
  area: AssistantArea,
  tools: [DashboardTool, OrderRole[]][],
  only: Pick<Entry, "operator" | "notInApp"> = {}
): Entry[] => tools.map(([tool, roles]) => ({ tool, roles, area, ...only }));

/**
 * What each side may ask for. That only keeps Claude from trying in vain: the
 * routes behind the tools check every call again.
 */
export const TOOLS: readonly Entry[] = [
  { tool: findSubmits, roles: EVERYONE },
  { tool: submitOverview, roles: EVERYONE },
  { tool: readMessages, roles: EVERYONE },
  { tool: listSteps, roles: EVERYONE },
  { tool: listOwnSteps, roles: INSIDE },
  { tool: listAppointments, roles: EVERYONE },
  { tool: listFiles, roles: EVERYONE },
  { tool: readFiles, roles: EVERYONE },
  { tool: listWaiting, roles: EVERYONE },
  { tool: chooseSubmit, roles: EVERYONE },
  { tool: sortFiles, roles: EVERYONE },
  { tool: writeMessage, roles: EVERYONE },
  { tool: searchEverywhere, roles: TEAM },
  // For whom it is the reason to come here.
  { tool: readRequests, roles: ["customer"] },
  { tool: readRequests, roles: INSIDE, area: "anforderungen" },
  { tool: answerRequest, roles: ["customer"] },
  { tool: answerRequest, roles: INSIDE, area: "anforderungen" },
  // On the building site, every day.
  { tool: addWorkTime, roles: ["crew"] },
  { tool: addWorkTime, roles: OFFICE, area: "auftrag" },

  ...inArea("auftrag", [
    [readOffers, ["office", "customer"]],
    [readMaterial, TEAM],
    [readWork, ["office", "crew", "customer"]],
    [readPapersTool, TEAM],
    [readClosing, ["office", "customer"]],
    [readSignatures, ["office", "crew", "customer"]],
    [addExtraService, TEAM],
    [addMaterial, OFFICE],
    [changeDetails, OFFICE],
    [createProject, OFFICE],
    [chooseServices, OFFICE],
    [draftOffer, OFFICE],
    [handleOffer, OFFICE],
    [draftPaperCard, OFFICE],
    [releasePapers, OFFICE],
    [draftAcceptance, TEAM],
    [sendSigned, TEAM],
    [closeProject, OFFICE],
  ]),
  ...inArea("schritte", [
    [moveStep, OFFICE],
    [addTasks, INSIDE],
    [changeTask, INSIDE],
    [planStep, INSIDE],
    [showPart, OFFICE],
  ]),
  ...inArea("termine", [
    [listFreeDays, ["office", "crew", "customer"]],
    [planBooking, TEAM],
    [moveBooking, OFFICE],
    [cancelBookingCard, TEAM],
    [confirmBooking, OFFICE],
    [answerBooking, TEAM],
    [exchangeTeam, OFFICE],
    [chooseDay, ["customer"]],
  ]),
  ...inArea("anforderungen", [
    [readWaiting, OFFICE],
    [askFor, OFFICE],
    [changeRequest, OFFICE],
    [remindMany, OFFICE],
  ]),
  ...inArea("ablaeufe", [
    [readProcesses, OFFICE],
    [changeProcess, OFFICE],
    [steerProcess, OFFICE],
  ]),
  ...inArea("alltag", [
    [readDaily, EVERYONE],
    [writeTask, TEAM],
    [changeNotices, EVERYONE],
    [fillFields, TEAM],
  ]),
  ...inArea("kontakte", [
    [readContacts, OFFICE],
    [saveContact, OFFICE],
    [joinContacts, OFFICE],
  ]),
  ...inArea("geld", [
    [readMoney, OFFICE],
    [draftInvoice, OFFICE],
    [handleInvoice, OFFICE],
    [enterPayment, OFFICE],
    [answerIncoming, OFFICE],
  ]),
  ...inArea("firmen", [
    [readPartners, INSIDE],
    [offerJob, OFFICE],
    [changeGuest, OFFICE],
    [answerJob, INSIDE],
    [sendPeople, INSIDE],
    [billJob, INSIDE],
    [saveAvailability, INSIDE],
    [saveQualification, INSIDE],
  ]),
  ...inArea("auswertung", [
    [readEvaluation, OFFICE],
    [settleCheck, OFFICE],
  ]),
  ...inArea("frageboegen", [
    [readForms, OFFICE],
    [draftForm, OFFICE],
    [publishForm, OFFICE],
    [combineQuestionnaires, OFFICE],
    [changeConfigurator, OFFICE],
  ]),
  ...inArea("einrichtung", [
    [readSetup, OFFICE],
    [changeSetup, OFFICE],
    [switchFeature, OFFICE],
    [changeCompany, OFFICE],
    [changeCalendarRules, OFFICE],
    [changeTemplate, OFFICE],
    [restoreSettings, OFFICE],
  ]),
  ...inArea("import", [
    [readImports, OFFICE],
    [uploadLists, OFFICE],
    [changeImport, OFFICE],
    [runImport, OFFICE],
  ]),
  ...inArea("gespraeche", [
    [readChats, EVERYONE],
    [changeChat, EVERYONE],
    [changeKeeping, OFFICE],
  ]),
  ...inArea("personen", [
    [listPeople, EVERYONE],
    [readHistory, OFFICE],
    [changeMember, EVERYONE],
    [readStaff, OFFICE],
    [invitePerson, OFFICE],
    [changeRights, OFFICE],
    [removePerson, OFFICE],
    [decideAccess, OFFICE],
    [changeTeam, OFFICE],
  ]),
  ...inArea(
    "abo",
    [
      [readSubscription, OFFICE],
      [changePlan, OFFICE],
    ],
    { notInApp: true }
  ),
  ...inArea("hilfe", [
    [readHelp, EVERYONE],
    [showTour, EVERYONE],
    [askOperator, EVERYONE],
  ]),
  ...inArea(
    "betreiber",
    [
      [readOperator, OFFICE],
      [answerCompany, OFFICE],
    ],
    { operator: true }
  ),
  ...inArea("loeschen", [[remove, EVERYONE]]),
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
            lines: [
              { label: say("Firma"), value: company.name },
              ...draft.lines,
            ],
          }))
        : answer;
    });
  };
  return { ...tool, run } as DashboardTool;
};

/** Who asks, and from where. */
export interface Asking {
  role: OrderRole;
  /** An administrator of the operator, at the operator. */
  isOperator?: boolean;
  /** In one of our apps. */
  isApp?: boolean;
}

export function toolsFor({ role, isOperator, isApp }: Asking): DashboardTool[] {
  const own = TOOLS.filter(
    ({ roles, operator, notInApp }) =>
      roles.includes(role) &&
      (!operator || !!isOperator) &&
      (!notInApp || !isApp)
  ).map(({ tool, area }) => whereAsked(area ? { ...tool, area } : tool));
  return [...own, areaTool(ASSISTANT_AREAS, own)];
}
