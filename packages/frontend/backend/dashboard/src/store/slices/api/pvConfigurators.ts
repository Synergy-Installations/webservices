import type { PvConfiguratorView } from "../../../pvConfigurator/configuratorStore";
import type { PvPlan } from "../../../pvConfigurator/plan";
import type { PvGuidePrices } from "../../../pvConfigurator/prices";
import { api } from "./api";

type Answer<T> = { success: boolean; data: T };

export interface ListedConfigurator extends PvConfiguratorView {
  /** Names of the questionnaires that show it. */
  usedIn: string[];
}

const URL = "dashboard/pv-configurators";
/** A refused save is an answer, not flakiness: never sent twice. */
const ONCE = { extraOptions: { maxRetries: 0 } };
/** Questionnaires offer them to choose from. */
const CHANGES = ["PvConfigurators", "Questionnaires"] as const;

/** Own PV-Konfiguratoren. Admins only; the routes check that. */
export const pvConfiguratorsApi = api.injectEndpoints({
  endpoints: (build) => ({
    getPvConfigurators: build.query<Answer<ListedConfigurator[]>, void>({
      query: () => ({ url: URL }),
      providesTags: ["PvConfigurators"],
    }),
    getPvConfigurator: build.query<Answer<ListedConfigurator>, string>({
      query: (id) => ({ url: `${URL}/${id}` }),
      providesTags: ["PvConfigurators"],
    }),
    createPvConfigurator: build.mutation<
      Answer<ListedConfigurator>,
      { name: string; copyOf?: string }
    >({
      ...ONCE,
      query: (body) => ({ url: URL, method: "POST", body }),
      invalidatesTags: [...CHANGES],
    }),
    savePvConfigurator: build.mutation<
      Answer<ListedConfigurator>,
      /** What was typed; the server reads it (pvConfigurator/options.ts). */
      { id: string; version: number; name: string; options: unknown }
    >({
      ...ONCE,
      query: ({ id, ...body }) => ({
        url: `${URL}/${id}`,
        method: "PUT",
        body,
      }),
      invalidatesTags: [...CHANGES],
    }),
    deletePvConfigurator: build.mutation<{ success: boolean }, string>({
      ...ONCE,
      query: (id) => ({ url: `${URL}/${id}`, method: "DELETE" }),
      invalidatesTags: [...CHANGES],
    }),
    uploadPvConfiguratorPrices: build.mutation<
      Answer<ListedConfigurator>,
      { id: string; list: unknown }
    >({
      ...ONCE,
      query: ({ id, list }) => ({
        url: `${URL}/${id}/prices`,
        method: "PUT",
        body: list,
      }),
      invalidatesTags: ["PvConfigurators"],
    }),
    removePvConfiguratorPrices: build.mutation<
      Answer<ListedConfigurator>,
      string
    >({
      ...ONCE,
      query: (id) => ({ url: `${URL}/${id}/prices`, method: "DELETE" }),
      invalidatesTags: ["PvConfigurators"],
    }),
    /** What a visitor would see, with what is saved. */
    askPvPrices: build.mutation<
      Answer<PvGuidePrices>,
      { configurator: string; plan: PvPlan }
    >({
      ...ONCE,
      query: (body) => ({ url: `${URL}/price`, method: "POST", body }),
    }),
  }),
});

export const {
  useGetPvConfiguratorsQuery,
  useGetPvConfiguratorQuery,
  useCreatePvConfiguratorMutation,
  useSavePvConfiguratorMutation,
  useDeletePvConfiguratorMutation,
  useUploadPvConfiguratorPricesMutation,
  useRemovePvConfiguratorPricesMutation,
  useAskPvPricesMutation,
} = pvConfiguratorsApi;
