import type { ArticleErrors } from "../../../material/article";
import type {
  AppliedImport,
  StoredArticle,
} from "../../../material/articleStore";
import type { PartnerErrors, PartnerInput } from "../../../material/partner";
import type {
  ColumnMapping,
  ImportDefaults,
  ImportRow,
} from "../../../material/priceImport";
import type { PriceSourceKey } from "../../../material/priceSource";
import type {
  CalculationValues,
  ValueErrors,
  ValueSection,
} from "../../../offers/calculationValues";
import type { Provenance } from "../../../platform/provenance";
import { api } from "./api";

type Answer<T> = { success: boolean; data: T };

export interface StoredPartner extends PartnerInput {
  _id: string;
}

/** A price as it is typed; the server reads `amount`. */
export interface TypedPrice extends Provenance {
  amount: string;
}

/** What a refused save says: a sentence, and one for each wrong field. */
export interface PriceProblem {
  error: string;
  fields?: PartnerErrors | ArticleErrors | ValueErrors;
}

export interface PriceImportRequest {
  partnerId: string | null;
  kind: PriceSourceKey;
  content: string;
  mapping: ColumnMapping;
  defaults: ImportDefaults;
  provenance: Provenance;
  accepted: number[];
  /** False: only say what would change. */
  apply: boolean;
}

const list = (type: "Partners" | "Articles") => [{ type, id: "LIST" }] as const;

/** „Partner & Preise“. For the office only; the routes check that. */
export const pricesApi = api.injectEndpoints({
  endpoints: (build) => ({
    getPartners: build.query<Answer<StoredPartner[]>, void>({
      extraOptions: { maxRetries: 1 },
      query: () => ({ url: "dashboard/partners" }),
      providesTags: list("Partners"),
    }),
    savePartner: build.mutation<
      Answer<StoredPartner>,
      { id: string | null; partner: unknown }
    >({
      // A refused value is an answer, not flakiness — never retry.
      extraOptions: { maxRetries: 0 },
      query: ({ id, partner }) => ({
        url: `dashboard/partners${id ? `/${id}` : ""}`,
        method: id ? "PUT" : "POST",
        body: partner as Record<string, unknown>,
      }),
      invalidatesTags: list("Partners"),
    }),
    getArticles: build.query<Answer<StoredArticle[]>, void>({
      extraOptions: { maxRetries: 1 },
      query: () => ({ url: "dashboard/articles" }),
      providesTags: list("Articles"),
    }),
    saveArticle: build.mutation<
      Answer<StoredArticle>,
      { id: string | null; article: unknown }
    >({
      extraOptions: { maxRetries: 0 },
      query: ({ id, article }) => ({
        url: `dashboard/articles${id ? `/${id}` : ""}`,
        method: id ? "PUT" : "POST",
        body: article as Record<string, unknown>,
      }),
      invalidatesTags: list("Articles"),
    }),
    getPriceMapping: build.query<
      Answer<{ mapping: ColumnMapping; defaults: ImportDefaults } | null>,
      string | null
    >({
      extraOptions: { maxRetries: 1 },
      query: (partnerId) => ({
        url: "dashboard/articles/import",
        params: partnerId ? { partnerId } : {},
      }),
      // Changes with every import.
      keepUnusedDataFor: 0,
      providesTags: [{ type: "Articles", id: "MAPPING" }],
    }),
    importPrices: build.mutation<
      Answer<{
        rows: ImportRow[];
        applied: Omit<AppliedImport, "changes"> | null;
      }>,
      PriceImportRequest
    >({
      extraOptions: { maxRetries: 0 },
      query: (body) => ({
        url: "dashboard/articles/import",
        method: "POST",
        body,
      }),
      invalidatesTags: (_result, error, { apply }) =>
        apply && !error
          ? [...list("Articles"), { type: "Articles", id: "MAPPING" }]
          : [],
    }),
    getCalculationValues: build.query<Answer<CalculationValues>, void>({
      extraOptions: { maxRetries: 1 },
      query: () => ({ url: "dashboard/calculation-values" }),
      providesTags: [{ type: "Settings", id: "CALCULATION" }],
    }),
    saveCalculationValues: build.mutation<
      Answer<CalculationValues>,
      { section: ValueSection; value: unknown; provenance: Provenance | null }
    >({
      extraOptions: { maxRetries: 0 },
      query: (body) => ({
        url: "dashboard/calculation-values",
        method: "PUT",
        body,
      }),
      onQueryStarted: async (_body, { dispatch, queryFulfilled }) => {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            pricesApi.util.updateQueryData(
              "getCalculationValues",
              undefined,
              () => data
            )
          );
        } catch {
          // The form says so.
        }
      },
    }),
    /** „Typische Positionen“ of one service. */
    saveServicePrices: build.mutation<
      Answer<CalculationValues>,
      { service: string; positions: unknown; provenance: Provenance | null }
    >({
      extraOptions: { maxRetries: 0 },
      query: (body) => ({
        url: "dashboard/calculation-values/services",
        method: "PUT",
        body,
      }),
      invalidatesTags: (_result, error) =>
        error ? [] : [{ type: "Settings", id: "CALCULATION" }],
    }),
  }),
});

export const {
  useGetPartnersQuery,
  useSavePartnerMutation,
  useGetArticlesQuery,
  useSaveArticleMutation,
  useGetPriceMappingQuery,
  useImportPricesMutation,
  useGetCalculationValuesQuery,
  useSaveCalculationValuesMutation,
  useSaveServicePricesMutation,
} = pricesApi;
