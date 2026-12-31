import type { ExportPage } from "../../../companies/dataExport";
import { api } from "./api";

type Answer<T> = { success: boolean; data: T };

const EXPORT = "dashboard/settings/data";
const once = { maxRetries: 0 };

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
  }),
});

export const {
  useGetDataExportsQuery,
  useAskForDataMutation,
  useWorkOnDataMutation,
} = companyDataApi;
