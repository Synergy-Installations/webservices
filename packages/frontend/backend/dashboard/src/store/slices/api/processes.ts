import type { HookState } from "../../../processes/hookStore";
import type { Process } from "../../../processes/process";
import type {
  LogFilter,
  ProcessCounts,
  ProcessRunView,
} from "../../../processes/runView";
import type { TryOutcome } from "../../../processes/tryProcess";
import { api } from "./api";

type Answer<T> = { success: boolean; data: T };

export interface ProjectProcesses {
  /** „Alle Abläufe anhalten“ */
  isPaused: boolean;
  mayManage: boolean;
  runs: ProcessRunView[];
  /** By hand, in this project, right now. */
  startable: Pick<Process, "id" | "name" | "note">[];
  /** Nobody else does it: the open page has to ask for it. */
  needsWork: boolean;
}

export type RunDeed =
  | "go"
  | "skip"
  | "pause"
  | "resume"
  | "stop"
  | "yes"
  | "no";

/** Null: a run of the company, changed on the page of the settings. */
export interface RunPlace {
  submitId: string | null;
  runId: string;
}

export interface ProcessOverview {
  counts: Record<string, ProcessCounts>;
  hooks: HookState[];
  /** The server has what it needs for other programs. */
  mayHaveHooks: boolean;
}

export interface LogQuery {
  process?: string;
  filter: LogFilter;
  before?: string;
}

export interface HookPlace {
  kind: "in" | "out";
  processId?: string;
}

export interface AssistantTrial {
  /** In dollars. */
  cost: number;
  result: string;
  why: string;
  wanted: { words: string; text: string; why: string; isCard: boolean }[];
  /** Why there is no result. */
  problem: string;
}

/** What a run can change in its project. */
const TOUCHED = [
  "Processes",
  "Requests",
  "Submits",
  "Steps",
  "Offers",
  "CustomFields",
  "Vaults",
  "Assets",
  "Today",
  "Tasks",
  "Messages",
  "UnreadMessages",
  "Bookings",
  "Calendar",
] as const;

const project = (submitId: string) => `dashboard/submits/${submitId}/processes`;
const SETTINGS = "dashboard/settings/processes";
const once = { maxRetries: 0 };

/** „Abläufe“: what goes on by itself, in a project and for the admins. */
export const processesApi = api.injectEndpoints({
  endpoints: (build) => ({
    getProjectProcesses: build.query<Answer<ProjectProcesses>, string>({
      query: (submitId) => ({ url: project(submitId) }),
      providesTags: ["Processes"],
    }),
    startProcess: build.mutation<
      Answer<{ run: ProcessRunView | null }>,
      { submitId: string; processId: string }
    >({
      extraOptions: once,
      query: ({ submitId, processId }) => ({
        url: project(submitId),
        method: "POST",
        body: { processId },
      }),
      invalidatesTags: [...TOUCHED],
    }),
    changeRun: build.mutation<
      Answer<{ run: ProcessRunView | null }>,
      RunPlace & { deed: RunDeed }
    >({
      extraOptions: once,
      query: ({ submitId, runId, deed }) => ({
        url: submitId
          ? `${project(submitId)}/${runId}`
          : `${SETTINGS}/runs/${runId}`,
        method: "POST",
        body: { do: deed },
      }),
      invalidatesTags: [...TOUCHED],
    }),
    decideCard: build.mutation<
      Answer<{
        run: ProcessRunView | null;
        result: { ok: boolean; text: string };
      }>,
      {
        submitId: string;
        runId: string;
        cardId: string;
        isYes: boolean;
        /** The words of the card, if the person has changed them. */
        words?: Record<string, string>;
      }
    >({
      extraOptions: once,
      query: ({ submitId, runId, cardId, isYes, words }) => ({
        url: `${project(submitId)}/${runId}/cards/${cardId}`,
        method: "POST",
        body: { ...words, do: isYes ? "yes" : "no" },
      }),
      invalidatesTags: [...TOUCHED],
    }),
    undoDeed: build.mutation<
      Answer<{ run: ProcessRunView }>,
      { submitId: string; runId: string; blockId: string; key: string }
    >({
      extraOptions: once,
      query: ({ submitId, runId, blockId, key }) => ({
        url: `${project(submitId)}/${runId}/undo`,
        method: "POST",
        body: { blockId, key },
      }),
      invalidatesTags: [...TOUCHED],
    }),
    workOnProcesses: build.mutation<Answer<{ didWork: boolean }>, string>({
      extraOptions: once,
      query: (submitId) => ({
        url: `${project(submitId)}/work`,
        method: "POST",
      }),
      invalidatesTags: [...TOUCHED],
    }),
    getProcessOverview: build.query<Answer<ProcessOverview>, void>({
      query: () => ({ url: SETTINGS }),
      providesTags: ["Processes"],
    }),
    getProcessRuns: build.query<
      Answer<{ runs: ProcessRunView[]; hasMore: boolean }>,
      LogQuery
    >({
      query: ({ process, filter, before }) => ({
        url: `${SETTINGS}/runs`,
        params: {
          filter,
          ...(process ? { process } : {}),
          ...(before ? { before } : {}),
        },
      }),
      providesTags: ["Processes"],
    }),
    stopProcess: build.mutation<Answer<{ stopped: number }>, string>({
      extraOptions: once,
      query: (processId) => ({
        url: `${SETTINGS}/${processId}/stop`,
        method: "POST",
      }),
      invalidatesTags: ["Processes"],
    }),
    /** The only answer that holds the address and the key. */
    renewHook: build.mutation<
      Answer<{ address: string; secret: string }>,
      HookPlace
    >({
      extraOptions: once,
      query: (body) => ({ url: `${SETTINGS}/hooks`, method: "POST", body }),
      invalidatesTags: ["Processes"],
    }),
    removeHook: build.mutation<{ success: boolean }, HookPlace>({
      extraOptions: once,
      query: (body) => ({ url: `${SETTINGS}/hooks`, method: "DELETE", body }),
      invalidatesTags: ["Processes"],
    }),
    tryProcess: build.mutation<
      Answer<TryOutcome>,
      {
        process: Process;
        submitId: string | null;
        choices: Record<string, string>;
      }
    >({
      extraOptions: once,
      query: (body) => ({ url: `${SETTINGS}/test`, method: "POST", body }),
    }),
    tryAssistant: build.mutation<
      Answer<AssistantTrial>,
      { process: Process; submitId: string; blockId: string }
    >({
      extraOptions: once,
      query: (body) => ({
        url: `${SETTINGS}/test/assistant`,
        method: "POST",
        body,
      }),
    }),
  }),
});

export const {
  useGetProjectProcessesQuery,
  useStartProcessMutation,
  useChangeRunMutation,
  useDecideCardMutation,
  useUndoDeedMutation,
  useWorkOnProcessesMutation,
  useGetProcessOverviewQuery,
  useGetProcessRunsQuery,
  useStopProcessMutation,
  useRenewHookMutation,
  useRemoveHookMutation,
  useTryProcessMutation,
  useTryAssistantMutation,
} = processesApi;
