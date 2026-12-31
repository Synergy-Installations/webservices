import { retry } from "@reduxjs/toolkit/query/react";
import { api } from "./api";
import {
  GetSubmitInterface,
  GetSubmitsInterface,
  SubmitInterface,
} from "@com.synergy/frontend-backend-dashboard/submit";
import type { ManualSubmitCreated } from "@com.synergy/frontend-backend-dashboard/manualSubmit";
import type { MessageDraft } from "@com.synergy/frontend-backend-dashboard/messageDraft";
import type { SubmitContents } from "@com.synergy/frontend-backend-dashboard/submitContents";

type SubmitResponse = { success: boolean; data: SubmitInterface };

// export interface User {
//   first_name: string;
//   last_name: string;
//   email: string;
//   phone: string;
// }

export const submitApi = api.injectEndpoints({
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
    getSubmits: build.query<any, void>({
      query: () => ({ url: "dashboard/submits" }),
      providesTags: (result = { success: false, data: [] }) => [
        ...result.data.map(
          ({ _id }: { _id: string }) => ({ type: "Submits", _id }) as const
        ),
        { type: "Submits" as const, id: "LIST" },
      ],
    }),
    addSubmit: build.mutation<any, Partial<any>>({
      query: (body) => ({
        url: `dashboard/submits`,
        method: "POST",
        body,
      }),
      invalidatesTags: [{ type: "Submits", id: "LIST" }],
    }),
    // „Neue Anfrage“: an Anfrage entered by hand (see manualSubmit.ts).
    addManualSubmit: build.mutation<
      { success: boolean; data: ManualSubmitCreated },
      Record<string, unknown>
    >({
      // A 400/403 is an answer, and a retry could create it twice.
      extraOptions: { maxRetries: 0 },
      query: (body) => ({
        url: `dashboard/submits/manual`,
        method: "POST",
        body,
      }),
      invalidatesTags: [{ type: "Submits", id: "LIST" }],
    }),
    /** Changes what was typed in „Neue Anfrage“ (see manualEdit.ts). */
    updateManualSubmit: build.mutation<
      { success: boolean; data: { oldCustomerStays: boolean } },
      { submitId: string } & Record<string, unknown>
    >({
      query: ({ submitId, ...body }) => ({
        url: `dashboard/submits/${submitId}/manual`,
        method: "PUT",
        body,
      }),
      invalidatesTags: (_result, _error, { submitId }) => [
        { type: "Submits", id: submitId },
        { type: "Submits", id: "LIST" },
        // A Montagetermin has a copy of the contact data.
        { type: "Calendar", id: "LIST" },
        { type: "Bookings", id: "LIST" },
      ],
    }),
    // „Nachricht einfügen“: values for the form out of a pasted message
    // (see messageDraft.ts). Saves nothing.
    readMessageDraft: build.mutation<
      { success: boolean; data: MessageDraft },
      { text: string }
    >({
      // Every try costs money; the office can press the button again.
      extraOptions: { maxRetries: 0 },
      query: (body) => ({
        url: `dashboard/submits/manual/draft`,
        method: "POST",
        body,
      }),
    }),
    getSubmit: build.query<GetSubmitInterface, string>({
      query: (id) => `dashboard/submits/${id}`,
      providesTags: (_post, _err, id) => [{ type: "Submits", id }],
    }),
    /** What would go with it: asked before it is deleted. */
    getSubmitContents: build.query<
      { success: boolean; data: SubmitContents },
      string
    >({
      query: (id) => `dashboard/submits/${id}/contents`,
      // Counted anew each time somebody asks.
      keepUnusedDataFor: 0,
    }),
    updateSubmit: build.mutation<any, Partial<any>>({
      query(data) {
        const { _id, ...body } = data;
        return {
          url: `dashboard/submits/${_id}`,
          method: "PUT",
          body: body,
        };
      },
      invalidatesTags: (post) => [{ type: "Submits", id: post?._id }],
    }),
    deleteSubmit: build.mutation<GetSubmitInterface, string>({
      // A 403/404 is an answer, not flakiness — never retry a delete.
      extraOptions: { maxRetries: 0 },
      query(submitId) {
        return {
          url: `dashboard/submits/${submitId}/`,
          method: "DELETE",
        };
      },
      invalidatesTags: (post, _, submitId) => [
        { type: "Submits", id: submitId },
        { type: "Submits" as const, id: "LIST" },
        // Deleting a Submit also removes its Montagetermin.
        { type: "Calendar" as const, id: "LIST" },
        { type: "Bookings" as const, id: "LIST" },
      ],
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
  useAddSubmitMutation,
  useAddManualSubmitMutation,
  useUpdateManualSubmitMutation,
  useReadMessageDraftMutation,
  useGetSubmitsQuery,
  useGetSubmitQuery,
  useGetSubmitContentsQuery,
  useUpdateSubmitMutation,
  useDeleteSubmitMutation,
  //   useDeleteItemMutation,
  //   useGetItemQuery,
  //   useGetItemsQuery,
  //   useLoginMutation,
  //   useUpdateItemMutation,
  //   useGetErrorProneQuery,
} = submitApi;

// export const {
//   endpoints: { getItem },
// } = postsApi;
