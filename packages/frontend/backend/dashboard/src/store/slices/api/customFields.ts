import type { CustomField, FieldValue } from "../../../builder/customFields";
import { api } from "./api";

type Answer<T> = { success: boolean; data: T };

export type FieldView = CustomField & { mayChange: boolean };

/** What one person sees of the own fields in one place. */
export interface CustomFieldsView {
  fields: FieldView[];
  /** By the id of the project, step or task, then of the field. */
  values: Record<string, Record<string, unknown>>;
}

/** The project itself, a step, or all tasks of a step. */
export interface FieldPlace {
  submitId: string;
  of: "project" | "step" | "task";
  stepId?: string;
}

export const customFieldsApi = api.injectEndpoints({
  endpoints: (build) => ({
    getCustomFields: build.query<Answer<CustomFieldsView>, FieldPlace>({
      extraOptions: { maxRetries: 1 },
      query: ({ submitId, of, stepId }) => ({
        url: `dashboard/submits/${submitId}/custom-fields`,
        params: { of, ...(stepId ? { step: stepId } : {}) },
      }),
      providesTags: ["CustomFields"],
    }),
    saveCustomFields: build.mutation<
      Answer<CustomFieldsView>,
      {
        place: FieldPlace;
        taskId?: string;
        values: Record<string, FieldValue | null>;
      }
    >({
      extraOptions: { maxRetries: 0 },
      query: ({ place: { submitId, of, stepId }, taskId, values }) => ({
        url: `dashboard/submits/${submitId}/custom-fields`,
        method: "PUT",
        body: { of, step: stepId, task: taskId, values },
      }),
      onQueryStarted: async ({ place }, { dispatch, queryFulfilled }) => {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            customFieldsApi.util.updateQueryData(
              "getCustomFields",
              place,
              () => data
            )
          );
        } catch {
          // The form says so.
        }
      },
      // The cards of the overview show some of them.
      invalidatesTags: (_result, error, { place }) =>
        !error && place.of === "project"
          ? [{ type: "Submits", id: "LIST" }]
          : [],
    }),
  }),
});

export const { useGetCustomFieldsQuery, useSaveCustomFieldsMutation } =
  customFieldsApi;
