import { retry } from "@reduxjs/toolkit/query/react";
import { api } from "./api";
import {
  GetMessagesInterface,
  MessageInterface,
} from "@com.synergy/frontend-backend-dashboard/message";
import {
  GetStepsInterface,
  StepInterface,
  GetStepInterface,
} from "@com.synergy/frontend-backend-dashboard/step";

/** Answer of POST …/step-templates (see api/dashboard/_stepTemplates.ts). */
export interface ApplyStepTemplatesResult {
  /** The new steps, in the order of the work. */
  created: { _id: string; title: string }[];
  /** The new current step, if the Anfrage had none; else null. */
  currentStepId: string | null;
}

// type MessageResponse = { success: boolean; data: MessageInterface[] };
// On modifications, we only send the modified message back as an object
// type MessageResponseMod = { success: boolean; data: MessageInterface };

// export interface User {
//   first_name: string;
//   last_name: string;
//   email: string;
//   phone: string;
// }

export const stepApi = api.injectEndpoints({
  endpoints: (build) => ({
    // login: build.mutation<{ token: string; user: User }, any>({
    //   query: (credentials: any) => ({
    //     url: "login",
    //     method: "POST",
    //     body: credentials,
    //   }),
    //   extraOptions: {
    //     backoff: () => {
    //       // We intentionally error once on login, and this breaks out of retrying. The next login attempt will succeed.
    //       retry.fail({ fake: "error" });
    //     },
    //   },
    // }),
    getSteps: build.query<GetStepsInterface, string>({
      query: (id) => ({ url: `dashboard/submits/${id}/steps` }),
      providesTags: (
        result = {
          success: false,
          data: { steps: [] },
        }
      ) => [
        ...result.data.steps.map(
          ({ _id }: { _id: string }) => ({ type: "Steps", _id }) as const
        ),
        { type: "Steps" as const, id: "LIST" },
      ],
    }),
    addStep: build.mutation<StepInterface, Partial<StepInterface>>({
      // Sent again after a lost answer, it would be there twice.
      extraOptions: { maxRetries: 0 },
      query: (body) => ({
        url: `dashboard/submits/${body.submitId}/steps`,
        method: "POST",
        body,
      }),
      invalidatesTags: [{ type: "Steps", id: "LIST" }],
    }),
    getStep: build.query<
      GetStepInterface,
      { submitId: string; stepId: string }
    >({
      query: ({ submitId, stepId }) =>
        `dashboard/submits/${submitId}/steps/${stepId}`,
      providesTags: (_post, _err, { submitId, stepId }) => [
        { type: "Steps", stepId },
      ],
    }),
    updateStep: build.mutation<any, Partial<any>>({
      query(data) {
        const { _id, submitId, ...body } = data;
        return {
          url: `dashboard/submits/${submitId}/steps/${_id}`,
          method: "PUT",
          body: body,
        };
      },
      // The title of the current step is the status of the Anfrage.
      invalidatesTags: (post) => [{ type: "Steps", id: post?._id }, "Submits"],
    }),
    /**
     * Deletes a step with its chat (admin or "Rechte zuteilen" on the step).
     * The Anfragen reload too: it may have been the current step.
     */
    deleteStep: build.mutation<
      { success: boolean; data: { _id: string; deletedMessages: number } },
      { submitId: string; stepId: string }
    >({
      // Errors here are answers (403/404), not flakiness — never retry.
      extraOptions: { maxRetries: 0 },
      query: ({ submitId, stepId }) => ({
        url: `dashboard/submits/${submitId}/steps/${stepId}`,
        method: "DELETE",
      }),
      invalidatesTags: [{ type: "Steps", id: "LIST" }, "Submits"],
    }),
    /**
     * Creates the chosen steps of the Vorlage (keys of STEP_KEYS) that an
     * Anfrage does not have yet; the first becomes current if none is
     * (admins and "Projekte anlegen"). The Anfragen reload too, for the new
     * status.
     */
    applyStepTemplates: build.mutation<
      { success: boolean; data: ApplyStepTemplatesResult },
      { submitId: string; templateKey?: string; stepKeys: string[] }
    >({
      // A 400/403 is an answer, and a retry could create the steps twice.
      extraOptions: { maxRetries: 0 },
      query: ({ submitId, ...body }) => ({
        url: `dashboard/submits/${submitId}/step-templates`,
        method: "POST",
        body,
      }),
      invalidatesTags: [{ type: "Steps", id: "LIST" }, "Submits"],
    }),
    //     deleteItem: build.mutation<{ success: boolean; id: number }, number>({
    //       query(id) {
    //         return {
    //           url: `dashboard/items/${id}`,
    //           method: "DELETE",
    //         };
    //       },
    //       invalidatesTags: (post) => [{ type: "Items", id: post?.id }],
    //     }),
    //     getErrorProne: build.query<{ success: boolean }, void>({
    //       query: () => "error-prone",
    //     }),
  }),
});

export const {
  useGetStepsQuery,
  useAddStepMutation,
  useGetStepQuery,
  useUpdateStepMutation,
  useDeleteStepMutation,
  useApplyStepTemplatesMutation,
  // useAddMessageMutation,
  // useGetMessagesQuery,
  // useGetSubmitsQuery,
  // useGetSubmitQuery,
  // useUpdateSubmitMutation,
  //   useDeleteItemMutation,
  //   useGetItemQuery,
  //   useGetItemsQuery,
  //   useLoginMutation,
  //   useUpdateItemMutation,
  //   useGetErrorProneQuery,
} = stepApi;

// export const {
//   endpoints: { getItem },
// } = postsApi;
