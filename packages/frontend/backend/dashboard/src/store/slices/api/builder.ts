import type { ListSetup } from "../../../builder/lists";
import type { RunView } from "../../../builder/ruleRuns";
import type { Rule } from "../../../builder/rules";
import type { SetupPart, StoredSetup } from "../../../builder/setupParts";
import type { TextKey, TextWords } from "../../../builder/texts";
import type { TryResult } from "../../../builder/tryRule";
import type { VersionView } from "../../../builder/history";
import type { PackagePart, SetupPackage } from "../../../builder/setupPackage";
import type { NewCompanyKind } from "../../../platform/companyRules";
import { api } from "./api";
import { meApi } from "./me";

type Answer<T> = { success: boolean; data: T };

const TAGS = {
  standards: "FeatureStandards",
  menu: "MenuSettings",
  services: "Services",
  customFields: "CustomFields",
  roles: "Roles",
  texts: "MailTexts",
  automations: "Automations",
  processes: "Processes",
  assistant: "Settings",
  forms: "Settings",
  notices: "Settings",
  tour: "Settings",
  starter: "FeatureStandards",
} as const satisfies Record<SetupPart, string>;

const urlOf = (part: SetupPart): string =>
  part === "standards"
    ? "dashboard/operator/standards"
    : `dashboard/settings/setup/${part}`;

/** Everything a version or a file can change; "Me" holds what one sees. */
const ALL_SETTINGS = [
  { type: "Me", id: "SELF" },
  "Settings",
  "SettingsHistory",
  "FeatureStandards",
  "MenuSettings",
  "Services",
  "CustomFields",
  "Roles",
  "MailTexts",
  "Automations",
  "Processes",
  "StepTemplates",
  "MontageUsers",
  "Calendar",
] as const;

export interface HistoryPage {
  versions: VersionView[];
  hasMore: boolean;
  areas: { key: string; name: string }[];
  /** Names by id. */
  people: Record<string, string>;
}

export interface PackageAnswer {
  name: string;
  madeAt: string;
  parts: PackagePart[];
}

export type StarterOverview = Record<
  NewCompanyKind,
  { name: string; madeAt: string } | null
>;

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
        // A service brings its Vorlage, and projects show it.
        ...(part === "services"
          ? (["Services", "StepTemplates"] as const)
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
    getSettingsHistory: build.query<
      Answer<HistoryPage>,
      { area: string; before: string | null }
    >({
      query: ({ area, before }) => ({
        url: "dashboard/settings/history",
        params: { ...(area ? { area } : {}), ...(before ? { before } : {}) },
      }),
      providesTags: ["SettingsHistory"],
    }),
    /** „Diese Fassung wiederherstellen“; `isTry` only says what changes. */
    restoreSettings: build.mutation<
      Answer<{ changes: VersionView["changes"] }>,
      { id: string; isTry: boolean }
    >({
      extraOptions: { maxRetries: 0 },
      query: (body) => ({
        url: "dashboard/settings/history",
        method: "POST",
        body,
      }),
      invalidatesTags: (result, _error, { isTry }) =>
        result && !isTry ? ALL_SETTINGS : [],
    }),
    /** The setup as a file. */
    getSetupPackage: build.query<Answer<SetupPackage>, void>({
      query: () => ({ url: "dashboard/settings/package" }),
      keepUnusedDataFor: 0,
    }),
    applySetupPackage: build.mutation<
      Answer<PackageAnswer>,
      { package: unknown; areas?: string[]; isTry: boolean }
    >({
      extraOptions: { maxRetries: 0 },
      query: (body) => ({
        url: "dashboard/settings/package",
        method: "POST",
        body,
      }),
      invalidatesTags: (result, _error, { isTry }) =>
        result && !isTry ? ALL_SETTINGS : [],
    }),
    /** What new companies begin with; only for the operator. */
    getStarter: build.query<Answer<StarterOverview>, void>({
      query: () => ({ url: "dashboard/operator/starter" }),
      providesTags: ["FeatureStandards"],
    }),
    saveStarter: build.mutation<
      Answer<StarterOverview>,
      { kind: NewCompanyKind; package: unknown }
    >({
      extraOptions: { maxRetries: 0 },
      query: (body) => ({
        url: "dashboard/operator/starter",
        method: "PUT",
        body,
      }),
      invalidatesTags: ["FeatureStandards", "SettingsHistory"],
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
  useGetSettingsHistoryQuery,
  useRestoreSettingsMutation,
  useLazyGetSetupPackageQuery,
  useApplySetupPackageMutation,
  useGetStarterQuery,
  useSaveStarterMutation,
} = builderApi;
