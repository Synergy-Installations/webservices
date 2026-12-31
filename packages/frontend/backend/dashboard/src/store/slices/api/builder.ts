import type { ListSetup } from "../../../builder/lists";
import type { RunView } from "../../../builder/ruleRuns";
import type { Rule } from "../../../builder/rules";
import type { SetupPart, StoredSetup } from "../../../builder/setupParts";
import type { TextKey, TextWords } from "../../../builder/texts";
import type { TryResult } from "../../../builder/tryRule";
import { api } from "./api";
import { meApi } from "./me";

type Answer<T> = { success: boolean; data: T };

const TAGS = {
  standards: "FeatureStandards",
  menu: "MenuSettings",
  customFields: "CustomFields",
  roles: "Roles",
  texts: "MailTexts",
  automations: "Automations",
} as const satisfies Record<SetupPart, string>;

const urlOf = (part: SetupPart): string =>
  part === "standards"
    ? "dashboard/operator/standards"
    : `dashboard/settings/setup/${part}`;

/** What a company sets up for itself. Admins only; the routes check that. */
export const builderApi = api.injectEndpoints({
  endpoints: (build) => ({
    getSetup: build.query<Answer<StoredSetup>, SetupPart>({
      extraOptions: { maxRetries: 1 },
      query: (part) => ({ url: urlOf(part) }),
      providesTags: (_result, _error, part) => [TAGS[part]],
    }),
    saveSetup: build.mutation<
      Answer<StoredSetup>,
      { part: SetupPart; value: unknown; version: number }
    >({
      // A refused value is an answer, not flakiness — never retry.
      extraOptions: { maxRetries: 0 },
      query: ({ part, ...body }) => ({ url: urlOf(part), method: "PUT", body }),
      // What was saved counts as loaded at once.
      onQueryStarted: async ({ part }, { dispatch, queryFulfilled }) => {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            builderApi.util.updateQueryData("getSetup", part, () => data)
          );
        } catch {
          // The form says so.
        }
      },
      // "Me" holds what this person sees of it.
      invalidatesTags: (_result, _error, { part }) => [
        { type: "Me", id: "SELF" },
        "SettingsHistory",
        ...(part === "customFields"
          ? (["CustomFields", { type: "Submits", id: "LIST" }] as const)
          : []),
        // Everybody with a changed role has other rights now.
        ...(part === "roles"
          ? ([{ type: "MontageUsers", id: "LIST" }] as const)
          : []),
      ],
    }),
    /** A mail with invented data, to the person themselves. */
    sendTestMail: build.mutation<
      Answer<{ to: string }>,
      { key: TextKey } & TextWords
    >({
      extraOptions: { maxRetries: 0 },
      query: (body) => ({
        url: "dashboard/settings/texts/test",
        method: "POST",
        body,
      }),
    }),
    /** How often a rule would have run; changes nothing. */
    tryRule: build.mutation<Answer<TryResult>, { rule: Rule }>({
      extraOptions: { maxRetries: 0 },
      query: (body) => ({
        url: "dashboard/settings/automations/test",
        method: "POST",
        body,
      }),
    }),
    getRuleRuns: build.query<Answer<RunView[]>, string>({
      query: (rule) => ({
        url: "dashboard/settings/automations/runs",
        params: { rule },
      }),
      // It goes on without this page.
      keepUnusedDataFor: 0,
      providesTags: ["Automations"],
    }),
    /** The start page of the person themselves. */
    saveOwnHome: build.mutation<Answer<ListSetup | null>, ListSetup>({
      extraOptions: { maxRetries: 0 },
      query: (body) => ({
        url: "dashboard/personal/home",
        method: "PUT",
        body,
      }),
      // Shown right away; "Me" brings the same again.
      onQueryStarted: async (_body, { dispatch, queryFulfilled }) => {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            meApi.util.updateQueryData("getMe", undefined, (me) => {
              if (me.data.arrangement) me.data.arrangement.ownHome = data.data;
            })
          );
        } catch {
          // The form says so.
        }
      },
      invalidatesTags: [{ type: "Me", id: "SELF" }],
    }),
  }),
});

export const {
  useGetSetupQuery,
  useSaveSetupMutation,
  useSaveOwnHomeMutation,
  useSendTestMailMutation,
  useTryRuleMutation,
  useGetRuleRunsQuery,
} = builderApi;
