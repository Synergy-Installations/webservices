import type { StepTask } from "../../../orders/stepTasks";
import type { StepTextEntry } from "../../../templates/stepTexts";
import type {
  TemplateContent,
  TemplateView,
} from "../../../templates/templateList";
import { api } from "./api";
import { stepApi } from "./step";

type Answer<T> = { success: boolean; data: T };

/** A task as the page gets it. */
export type TaskView = StepTask & { doneByName?: string | null };

/** What the tasks add to a step, for who may see them. */
export interface StepPlanView {
  tasks?: TaskView[];
  dueDate?: string | null;
  assigneeId?: string | null;
  assigneeName?: string | null;
}

/** One line of „Meine Aufgaben“. */
export interface MyStep {
  _id: string;
  submitId: string;
  projectName: string;
  title: string;
  dueDate: string | null;
  tasks: { done: number; total: number };
  /** Only if the project belongs to another company. */
  company?: { id: string; name: string };
}

type StepRef = { submitId: string; stepId: string };
type StepAnswer = Answer<{ step: StepPlanView & { _id: string } }>;

export type TaskChange =
  | { done: boolean }
  | { photo: unknown }
  | { removePhoto: string }
  | { move: "up" | "down" }
  | { title: string; needsPhoto: boolean };

// A refused change is an answer, and a retry could do it twice.
const extraOptions = { maxRetries: 0 };

/** Writes into the step wherever it is on the page: alone and in the list. */
const patchStep = (
  { submitId, stepId }: StepRef,
  patch: (step: any) => void
) => [
  stepApi.util.updateQueryData("getStep", { submitId, stepId }, (draft) => {
    if (draft?.data?.step) patch(draft.data.step);
  }),
  stepApi.util.updateQueryData("getSteps", submitId, (draft) => {
    const step = draft?.data?.steps?.find(
      (entry) => String(entry._id) === stepId
    );
    if (step) patch(step);
  }),
];

/** Takes the step of the answer over, so the page shows it at once. */
async function keepStep(
  ref: StepRef,
  dispatch: (action: any) => unknown,
  queryFulfilled: Promise<{ data: StepAnswer }>
): Promise<boolean> {
  try {
    const { step } = (await queryFulfilled).data.data;
    for (const action of patchStep(ref, (draft) =>
      Object.assign(draft, { description: undefined }, step)
    )) {
      dispatch(action);
    }
    return true;
  } catch {
    return false;
  }
}

export const orderStepsApi = api.injectEndpoints({
  endpoints: (build) => ({
    getMySteps: build.query<Answer<{ steps: MyStep[] }>, void>({
      extraOptions: { maxRetries: 1 },
      query: () => ({ url: "dashboard/steps/mine" }),
      providesTags: [{ type: "Tasks", id: "MINE" }],
    }),
    addTask: build.mutation<
      StepAnswer,
      StepRef &
        ({ title: string; needsPhoto: boolean } | { fromDescription: true })
    >({
      extraOptions,
      query: ({ submitId, stepId, ...body }) => ({
        url: `dashboard/submits/${submitId}/steps/${stepId}/tasks`,
        method: "POST",
        body,
      }),
      onQueryStarted: (ref, { dispatch, queryFulfilled }) => {
        keepStep(ref, dispatch, queryFulfilled);
      },
      invalidatesTags: [{ type: "Tasks", id: "MINE" }],
    }),
    changeTask: build.mutation<
      StepAnswer,
      StepRef & { taskId: string; change: TaskChange }
    >({
      extraOptions,
      query: ({ submitId, stepId, taskId, change }) => ({
        url: `dashboard/submits/${submitId}/steps/${stepId}/tasks/${taskId}`,
        method: "PATCH",
        body: change,
      }),
      // A tick shows at once and goes back if it could not be saved.
      onQueryStarted: async (
        { taskId, change, ...ref },
        { dispatch, queryFulfilled }
      ) => {
        const undo =
          "done" in change
            ? patchStep(ref, (step) => {
                const task = step.tasks?.find(
                  (entry: TaskView) => entry.id === taskId
                );
                if (task) {
                  Object.assign(task, { done: change.done, doneByName: null });
                }
              }).map((action) => dispatch(action))
            : [];
        if (!(await keepStep(ref, dispatch, queryFulfilled))) {
          undo.forEach((patch: any) => patch.undo());
        }
      },
      invalidatesTags: [{ type: "Tasks", id: "MINE" }],
    }),
    deleteTask: build.mutation<StepAnswer, StepRef & { taskId: string }>({
      extraOptions,
      query: ({ submitId, stepId, taskId }) => ({
        url: `dashboard/submits/${submitId}/steps/${stepId}/tasks/${taskId}`,
        method: "DELETE",
      }),
      onQueryStarted: (ref, { dispatch, queryFulfilled }) => {
        keepStep(ref, dispatch, queryFulfilled);
      },
      invalidatesTags: [{ type: "Tasks", id: "MINE" }],
    }),
    getStepPeople: build.query<
      Answer<{ people: { _id: string; name: string }[] }>,
      StepRef
    >({
      extraOptions: { maxRetries: 1 },
      query: ({ submitId, stepId }) => ({
        url: `dashboard/submits/${submitId}/steps/${stepId}/plan`,
      }),
      // Who takes part may change on another tab.
      keepUnusedDataFor: 0,
    }),
    planStep: build.mutation<
      StepAnswer,
      StepRef & { dueDate?: string | null; assigneeId?: string | null }
    >({
      extraOptions,
      query: ({ submitId, stepId, ...body }) => ({
        url: `dashboard/submits/${submitId}/steps/${stepId}/plan`,
        method: "PUT",
        body,
      }),
      onQueryStarted: ({ submitId, stepId }, { dispatch, queryFulfilled }) => {
        keepStep({ submitId, stepId }, dispatch, queryFulfilled);
      },
      invalidatesTags: [{ type: "Tasks", id: "MINE" }],
    }),
    /** All steps of an Anfrage in their new order. */
    orderSteps: build.mutation<
      Answer<{ stepIds: string[] }>,
      { submitId: string; stepIds: string[] }
    >({
      extraOptions,
      query: ({ submitId, stepIds }) => ({
        url: `dashboard/submits/${submitId}/steps/order`,
        method: "PUT",
        body: { stepIds },
      }),
      onQueryStarted: async (
        { submitId, stepIds },
        { dispatch, queryFulfilled }
      ) => {
        const patch = dispatch(
          stepApi.util.updateQueryData("getSteps", submitId, (draft) => {
            draft?.data?.steps?.sort(
              (a, b) =>
                stepIds.indexOf(String(a._id)) - stepIds.indexOf(String(b._id))
            );
          })
        );
        try {
          await queryFulfilled;
        } catch {
          patch.undo();
        }
      },
      invalidatesTags: [{ type: "Steps", id: "LIST" }],
    }),

    getStepTexts: build.query<Answer<{ entries: StepTextEntry[] }>, void>({
      extraOptions: { maxRetries: 1 },
      query: () => ({ url: "dashboard/step-texts" }),
      providesTags: [{ type: "StepTemplates", id: "TEXTS" }],
      keepUnusedDataFor: 600,
    }),
    getStepTemplates: build.query<Answer<{ templates: TemplateView[] }>, void>({
      extraOptions: { maxRetries: 1 },
      query: () => ({ url: "dashboard/step-templates" }),
      providesTags: [{ type: "StepTemplates", id: "LIST" }],
    }),
    saveStepTemplate: build.mutation<
      Answer<{ templates: TemplateView[] }>,
      { key: string; version: number } & TemplateContent
    >({
      extraOptions,
      query: ({ key, ...body }) => ({
        url: `dashboard/step-templates/${encodeURIComponent(key)}`,
        method: "PUT",
        body,
      }),
      invalidatesTags: (result) => (result ? ["StepTemplates"] : []),
    }),
    copyStepTemplate: build.mutation<
      Answer<{ key: string; templates: TemplateView[] }>,
      { copyOf: string }
    >({
      extraOptions,
      query: (body) => ({
        url: "dashboard/step-templates",
        method: "POST",
        body,
      }),
      invalidatesTags: (result) => (result ? ["StepTemplates"] : []),
    }),
    makeStandardTemplate: build.mutation<
      Answer<{ templates: TemplateView[] }>,
      { key: string }
    >({
      extraOptions,
      query: ({ key }) => ({
        url: `dashboard/step-templates/${encodeURIComponent(key)}`,
        method: "PATCH",
        body: { isStandard: true },
      }),
      invalidatesTags: (result) => (result ? ["StepTemplates"] : []),
    }),
    /** Back to the one of the program, or a copy gone for good. */
    resetStepTemplate: build.mutation<
      Answer<{ templates: TemplateView[] }>,
      { key: string }
    >({
      extraOptions,
      query: ({ key }) => ({
        url: `dashboard/step-templates/${encodeURIComponent(key)}`,
        method: "DELETE",
      }),
      invalidatesTags: (result) => (result ? ["StepTemplates"] : []),
    }),
  }),
});

export const {
  useGetMyStepsQuery,
  useAddTaskMutation,
  useChangeTaskMutation,
  useDeleteTaskMutation,
  useGetStepPeopleQuery,
  usePlanStepMutation,
  useOrderStepsMutation,
  useGetStepTextsQuery,
  useGetStepTemplatesQuery,
  useSaveStepTemplateMutation,
  useCopyStepTemplateMutation,
  useMakeStandardTemplateMutation,
  useResetStepTemplateMutation,
} = orderStepsApi;
