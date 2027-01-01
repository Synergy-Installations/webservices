import type {
  DigestTime,
  NoticeList,
  NoticeSettings,
  NoticeStandards,
  Occasion,
  Updates,
} from "../../../daily/notices";
import { api } from "./api";

type Answer<T> = { success: boolean; data: T };

export interface OwnNotices {
  settings: NoticeSettings;
  /** What the company set for everybody. */
  standards: NoticeStandards;
  digest: DigestTime;
  occasions: Occasion[];
  /** Customers: how much they hear of their project; null: nobody asks. */
  updates: Updates | null;
  muted: { id: string; name: string }[];
}

const extraOptions = { maxRetries: 0 };

export const noticesApi = api.injectEndpoints({
  endpoints: (build) => ({
    getNotices: build.query<Answer<NoticeList>, void>({
      extraOptions: { maxRetries: 1 },
      query: () => ({ url: "dashboard/notices" }),
      providesTags: ["Notifications"],
    }),
    readNotices: build.mutation<
      Answer<undefined>,
      { id: string } | { all: true }
    >({
      extraOptions,
      query: (body) => ({
        url: "dashboard/notices/read",
        method: "POST",
        body,
      }),
      invalidatesTags: ["Notifications"],
    }),
    muteProject: build.mutation<
      Answer<undefined>,
      { submitId: string; muted: boolean }
    >({
      extraOptions,
      query: (body) => ({
        url: "dashboard/notices/mute",
        method: "POST",
        body,
      }),
      invalidatesTags: ["Notifications", "PersonalSettings"],
    }),
    getOwnNotices: build.query<Answer<OwnNotices>, void>({
      extraOptions: { maxRetries: 1 },
      query: () => ({ url: "dashboard/personal/notices" }),
      providesTags: ["PersonalSettings"],
    }),
    saveOwnNotices: build.mutation<Answer<OwnNotices>, NoticeSettings>({
      extraOptions,
      query: (body) => ({
        url: "dashboard/personal/notices",
        method: "PUT",
        body,
      }),
      onQueryStarted: async (_body, { dispatch, queryFulfilled }) => {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            noticesApi.util.updateQueryData(
              "getOwnNotices",
              undefined,
              () => data
            )
          );
        } catch {
          // The form says so.
        }
      },
      invalidatesTags: ["Notifications"],
    }),
  }),
});

export const {
  useGetNoticesQuery,
  useReadNoticesMutation,
  useMuteProjectMutation,
  useGetOwnNoticesQuery,
  useSaveOwnNoticesMutation,
} = noticesApi;
