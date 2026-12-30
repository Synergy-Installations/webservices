import type { ClosingCheck, ClosingEntry } from "../../../closing/closing";
import type {
  ComparisonChoice,
  ComparisonTotals,
  DecidedRow,
} from "../../../closing/comparison";
import type { PostCalculation } from "../../../closing/postCalculation";
import { api } from "./api";

export interface ClosingView {
  /** May close the project and open it again. */
  mayManage: boolean;
  revision: number;
  isClosed: boolean;
  entries: (Omit<ClosingEntry, "by"> & { byName: string })[];
  checks: ClosingCheck[];
  /** Only for who may see prices. */
  prices: {
    mayDecide: boolean;
    offer: { name: string; title: string } | null;
    rows: DecidedRow[];
    totals: ComparisonTotals;
    /** null without an accepted offer. */
    calculation: PostCalculation | null;
  } | null;
}

type Answer = { success: boolean; data: ClosingView };

const extraOptions = { maxRetries: 0 };

/** The page „Abschluss“ of an Anfrage; the routes check the rights. */
export const closingApi = api.injectEndpoints({
  endpoints: (build) => {
    /** Every answer is the whole page, so nothing has to be loaded again. */
    const onQueryStarted = async (
      { submitId }: { submitId: string },
      {
        dispatch,
        queryFulfilled,
      }: {
        dispatch: (action: any) => unknown;
        queryFulfilled: Promise<{ data: Answer }>;
      }
    ): Promise<void> => {
      try {
        const { data } = await queryFulfilled;
        dispatch(
          closingApi.util.updateQueryData("getClosing", submitId, () => data)
        );
      } catch {
        // The page says so.
      }
    };
    return {
      getClosing: build.query<Answer, string>({
        extraOptions: { maxRetries: 1 },
        query: (submitId) => ({ url: `dashboard/submits/${submitId}/closing` }),
        providesTags: (_result, _error, submitId) => [
          { type: "ProjectClosing", id: submitId },
        ],
      }),
      changeClosing: build.mutation<
        Answer,
        {
          submitId: string;
          action: "close" | "reopen";
          revision: number;
          reason: string;
        }
      >({
        extraOptions,
        query: ({ submitId, ...body }) => ({
          url: `dashboard/submits/${submitId}/closing`,
          method: "POST",
          body,
        }),
        onQueryStarted,
      }),
      decideComparison: build.mutation<
        Answer,
        {
          submitId: string;
          decisions: {
            key: string;
            basis: string;
            choice: ComparisonChoice;
            reason: string;
          }[];
        }
      >({
        extraOptions,
        query: ({ submitId, decisions }) => ({
          url: `dashboard/submits/${submitId}/closing/decisions`,
          method: "PUT",
          body: { decisions },
        }),
        onQueryStarted,
      }),
    };
  },
});

export const {
  useGetClosingQuery,
  useChangeClosingMutation,
  useDecideComparisonMutation,
} = closingApi;
