import type { ClosingPage, DeletionPage } from "../../../companies/closing";
import type { ExportPage } from "../../../companies/dataExport";
import { api } from "./api";

type Answer<T> = { success: boolean; data: T };

const EXPORT = "dashboard/settings/data";
const CLOSING = `${EXPORT}/closing`;
const once = { maxRetries: 0 };
const CLOSING_TAGS = [
  { type: "Companies", id: "CLOSING" },
  { type: "Me", id: "SELF" },
] as const;

/** Address of a package, for a link; asks for the login itself. */
export const exportPartUrl = (exportId: string, partId: string): string =>
  `/api/${EXPORT}/${exportId}/${partId}`;

/** „Daten“: taking them along, and closing the company. */
export const companyDataApi = api.injectEndpoints({
  endpoints: (build) => ({
    getDataExports: build.query<Answer<ExportPage>, void>({
      query: () => ({ url: EXPORT }),
      providesTags: ["DataExports"],
    }),
    askForData: build.mutation<Answer<ExportPage>, void>({
      extraOptions: once,
      query: () => ({ url: EXPORT, method: "POST", body: {} }),
      invalidatesTags: ["DataExports"],
    }),
    /** Packs the next piece while the page is open. */
    workOnData: build.mutation<Answer<ExportPage>, void>({
      extraOptions: once,
      query: () => ({ url: `${EXPORT}/work`, method: "POST", body: {} }),
      invalidatesTags: ["DataExports"],
    }),

    // --- Closing the company
    getClosing: build.query<Answer<ClosingPage>, void>({
      query: () => ({ url: CLOSING }),
      providesTags: [CLOSING_TAGS[0]],
    }),
    askToClose: build.mutation<Answer<ClosingPage>, { reason: string }>({
      extraOptions: once,
      query: (body) => ({ url: CLOSING, method: "POST", body }),
      invalidatesTags: [...CLOSING_TAGS],
    }),
    takeBackClosing: build.mutation<Answer<ClosingPage>, void>({
      extraOptions: once,
      query: () => ({ url: CLOSING, method: "DELETE" }),
      invalidatesTags: [...CLOSING_TAGS],
    }),

    // --- Operator
    getDeletion: build.query<Answer<DeletionPage>, string>({
      query: (id) => ({ url: `dashboard/operator/companies/${id}/deletion` }),
      providesTags: (_answer, _error, id) => [{ type: "Companies", id }],
    }),
    /** One piece; to be asked again until it is done. */
    deleteCompany: build.mutation<
      Answer<{ isDone: boolean; page: DeletionPage }>,
      { id: string; name: string }
    >({
      extraOptions: once,
      query: ({ id, name }) => ({
        url: `dashboard/operator/companies/${id}/deletion`,
        method: "POST",
        body: { name },
      }),
      invalidatesTags: (answer, _error, { id }) =>
        // Not between the pieces: each time everything would be counted.
        answer && !answer.data.isDone
          ? []
          : [
              { type: "Companies", id },
              { type: "Companies", id: "LIST" },
            ],
    }),
  }),
});

export const {
  useGetDataExportsQuery,
  useAskForDataMutation,
  useWorkOnDataMutation,
  useGetClosingQuery,
  useAskToCloseMutation,
  useTakeBackClosingMutation,
  useGetDeletionQuery,
  useDeleteCompanyMutation,
} = companyDataApi;
