import type { CheckEntry, HiddenEntry } from "../../../closing/weeklyCheck";
import { api } from "./api";

type Answer = {
  success: boolean;
  data: { open: CheckEntry[]; hidden: HiddenEntry[] };
};

const url = "dashboard/weekly-check";
const extraOptions = { maxRetries: 0 };

/** „Prüfliste“, for the office; every answer is the whole list. */
export const weeklyCheckApi = api.injectEndpoints({
  endpoints: (build) => {
    const onQueryStarted = async (
      _arg: unknown,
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
          weeklyCheckApi.util.updateQueryData(
            "getWeeklyCheck",
            undefined,
            () => data
          )
        );
      } catch {
        // The page says so.
      }
    };
    return {
      getWeeklyCheck: build.query<Answer, void>({
        extraOptions: { maxRetries: 1 },
        query: () => ({ url }),
        providesTags: ["WeeklyCheck"],
      }),
      noteCheckEntry: build.mutation<
        Answer,
        { key: string } & ({ kind: "done" } | { kind: "ignore"; until: string })
      >({
        extraOptions,
        query: (body) => ({ url, method: "POST", body }),
        onQueryStarted,
      }),
      showCheckEntry: build.mutation<Answer, { key: string }>({
        extraOptions,
        query: (body) => ({ url, method: "DELETE", body }),
        onQueryStarted,
      }),
    };
  },
});

export const {
  useGetWeeklyCheckQuery,
  useNoteCheckEntryMutation,
  useShowCheckEntryMutation,
} = weeklyCheckApi;
