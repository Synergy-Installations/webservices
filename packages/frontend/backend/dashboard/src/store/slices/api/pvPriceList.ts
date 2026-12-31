import type { StoredPriceListInfo } from "../../../pvConfigurator/priceListStore";
import { api } from "./api";

type InfoResponse = { success: boolean; data: StoredPriceListInfo | null };

export const pvPriceListApi = api
  .enhanceEndpoints({ addTagTypes: ["PvPriceList"] })
  .injectEndpoints({
    endpoints: (build) => ({
      getPvPriceList: build.query<InfoResponse, void>({
        extraOptions: { maxRetries: 0 },
        query: () => ({ url: "dashboard/pv-preise" }),
        providesTags: ["PvPriceList"],
      }),
      uploadPvPriceList: build.mutation<InfoResponse, unknown>({
        // A refused file is an answer, not flakiness — never retry.
        extraOptions: { maxRetries: 0 },
        query: (list) => ({
          url: "dashboard/pv-preise",
          method: "PUT",
          body: list,
        }),
        invalidatesTags: ["PvPriceList"],
      }),
      removePvPriceList: build.mutation<InfoResponse, void>({
        extraOptions: { maxRetries: 0 },
        query: () => ({ url: "dashboard/pv-preise", method: "DELETE" }),
        invalidatesTags: ["PvPriceList"],
      }),
    }),
  });

export const {
  useGetPvPriceListQuery,
  useUploadPvPriceListMutation,
  useRemovePvPriceListMutation,
} = pvPriceListApi;
