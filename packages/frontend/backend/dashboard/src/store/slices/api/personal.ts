import type { AccountPage } from "../../../portal/accountRules";
import type { PersonalProfile } from "../../../portal/personal";
import { api } from "./api";

type Answer<T> = { success: boolean; data: T };

const once = { maxRetries: 0 };
const PROFILE = { type: "PersonalSettings", id: "PROFILE" } as const;
const CALENDAR = { type: "PersonalSettings", id: "CALENDAR" } as const;

/** „Persönliche Einstellungen“: of the person, in every company. */
export const personalApi = api.injectEndpoints({
  endpoints: (build) => ({
    getPersonalProfile: build.query<Answer<PersonalProfile>, void>({
      query: () => ({ url: "dashboard/personal/profile" }),
      providesTags: [PROFILE],
    }),
    savePersonalProfile: build.mutation<
      Answer<PersonalProfile>,
      Partial<PersonalProfile>
    >({
      extraOptions: once,
      query: (body) => ({
        url: "dashboard/personal/profile",
        method: "PUT",
        body,
      }),
      invalidatesTags: [PROFILE, { type: "Me", id: "SELF" }],
    }),
    getCalendarLink: build.query<Answer<{ link: string | null }>, void>({
      query: () => ({ url: "dashboard/personal/calendar" }),
      providesTags: [CALENDAR],
    }),
    /** `true`: a new link, the old one stops. `false`: none any more. */
    changeCalendarLink: build.mutation<
      Answer<{ link: string | null }>,
      boolean
    >({
      extraOptions: once,
      query: (isWanted) => ({
        url: "dashboard/personal/calendar",
        method: isWanted ? "POST" : "DELETE",
      }),
      invalidatesTags: [CALENDAR],
    }),
    getAccount: build.query<Answer<AccountPage>, void>({
      query: () => ({ url: "dashboard/personal/account" }),
      // Somebody may have become an admin in the meantime.
      keepUnusedDataFor: 0,
    }),
    /** Nothing is loaded again afterwards: there is nobody any more. */
    deleteAccount: build.mutation<Answer<null>, void>({
      extraOptions: once,
      query: () => ({
        url: "dashboard/personal/account",
        method: "DELETE",
        body: { isRead: true },
      }),
    }),
  }),
});

export const {
  useGetPersonalProfileQuery,
  useSavePersonalProfileMutation,
  useGetCalendarLinkQuery,
  useChangeCalendarLinkMutation,
  useGetAccountQuery,
  useDeleteAccountMutation,
} = personalApi;
