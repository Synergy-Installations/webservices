import type { ServiceSummary } from "../../../services/summary";
import type { ProjectServicesView } from "../../../services/projectView";
import type { SubmitService } from "../../../services/ofProject";
import { api } from "./api";

type Answer<T> = { success: boolean; data: T };

/** „Leistungen“: what there is, and those of a project. */
export const servicesApi = api.injectEndpoints({
  endpoints: (build) => ({
    /** For everybody of the company: names, units and who does what. */
    getServices: build.query<Answer<ServiceSummary[]>, void>({
      query: () => ({ url: "dashboard/services" }),
      extraOptions: { maxRetries: 1 },
      providesTags: ["Services"],
    }),
    /** `keys`: also which steps would come with these services. */
    getProjectServices: build.query<
      Answer<ProjectServicesView>,
      { submitId: string; keys: readonly string[] }
    >({
      query: ({ submitId, keys }) => ({
        url: `dashboard/submits/${submitId}/services`,
        params: keys.length ? { keys: keys.join(",") } : {},
      }),
      keepUnusedDataFor: 0,
      extraOptions: { maxRetries: 1 },
      providesTags: (_result, _error, { submitId }) => [
        { type: "Submits", id: submitId },
        "Services",
      ],
    }),
    saveProjectServices: build.mutation<
      Answer<{ services: SubmitService[]; created: { title: string }[] }>,
      { submitId: string; keys: string[]; stepKeys: string[] }
    >({
      // A refused change is an answer, and a retry could come too late.
      extraOptions: { maxRetries: 0 },
      query: ({ submitId, ...body }) => ({
        url: `dashboard/submits/${submitId}/services`,
        method: "PUT",
        body,
      }),
      invalidatesTags: (_result, _error, { submitId }) => [
        { type: "Submits", id: submitId },
        { type: "Submits", id: "LIST" },
        "Steps",
      ],
    }),
    /** One questionnaire for several services; opens in the editor. */
    createServiceForm: build.mutation<
      Answer<{ id: string; name: string }>,
      { name: string; keys: string[] }
    >({
      extraOptions: { maxRetries: 0 },
      query: (body) => ({
        url: "dashboard/services/questionnaire",
        method: "POST",
        body,
      }),
      invalidatesTags: ["Questionnaires"],
    }),
    /** An example picture; counts once the service is saved with its id. */
    addServicePicture: build.mutation<Answer<{ id: string }>, File>({
      extraOptions: { maxRetries: 0 },
      query: (file) => ({
        url: "dashboard/services/pictures",
        method: "POST",
        params: { name: file.name },
        headers: { "Content-Type": "application/octet-stream" },
        body: file,
      }),
    }),
  }),
});

export const {
  useGetServicesQuery,
  useGetProjectServicesQuery,
  useSaveProjectServicesMutation,
  useCreateServiceFormMutation,
  useAddServicePictureMutation,
} = servicesApi;
