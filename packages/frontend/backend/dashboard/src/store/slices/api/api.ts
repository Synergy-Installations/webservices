import {
  type BaseQueryFn,
  createApi,
  type FetchArgs,
  fetchBaseQuery,
  type FetchBaseQueryError,
  retry,
} from "@reduxjs/toolkit/query/react";
import { asShownHere } from "../../../billing/planHint";
import { companyHeaders } from "../../../platform/chosenCompany";
import { isCompanyRefusal } from "../../../platform/companyRules";
import { noteProblem } from "../../../platform/lastProblem";
import { maxRetriesFrom, shouldRetryRequest } from "./retryPolicy";
import { apiPath } from "../../../language/languages";

const queryBelow = (baseUrl: string) =>
  fetchBaseQuery({
    baseUrl,
    prepareHeaders: (headers) => {
      // Which company this tab works in; only if the person chose one.
      for (const [name, value] of Object.entries(companyHeaders())) {
        headers.set(name, value);
      }
      return headers;
    },
  });

/** The answers come in the language of the page, see languages.ts. */
const plainQueries = new Map<string, ReturnType<typeof queryBelow>>();
const plainQuery: ReturnType<typeof queryBelow> = (...request) => {
  const baseUrl = apiPath("/api");
  const query = plainQueries.get(baseUrl) ?? queryBelow(baseUrl);
  plainQueries.set(baseUrl, query);
  return query(...request);
};

type Query = BaseQueryFn<
  string | FetchArgs,
  unknown,
  FetchBaseQueryError,
  { maxRetries?: number }
>;

const baseQuery: Query = async (args, queryApi, extraOptions) => {
  const result = await plainQuery(args, queryApi, extraOptions);
  if (result.error && "data" in result.error) {
    result.error.data = asShownHere(result.error.data);
  }
  if (result.error && !queryApi.signal.aborted) {
    noteProblem(typeof args === "string" ? { url: args } : args, result.error);
  }
  // The person was taken out of the company meanwhile: asking again who they
  // are makes the header say so (CompanyNotice).
  if (
    queryApi.endpoint !== "getMe" &&
    isCompanyRefusal(result.error, "COMPANY_NOT_MEMBER")
  ) {
    queryApi.dispatch(api.util.invalidateTags([{ type: "Me", id: "SELF" }]));
  }
  return result;
};

// Network and server errors are repeated, "no access" or "not found" are not
// (see retryPolicy.ts). `extraOptions: { maxRetries }` still works.
const baseQueryWithRetry = retry(baseQuery, {
  retryCondition: (error, _args, { attempt, extraOptions }) =>
    shouldRetryRequest(error, attempt, maxRetriesFrom(extraOptions)),
});

/**
 * Create a base API to inject endpoints into elsewhere.
 * Components using this API should import from the injected site,
 * in order to get the appropriate types,
 * and to ensure that the file injecting the endpoints is loaded
 */
export const api = createApi({
  /**
   * `reducerPath` is optional and will not be required by most users.
   * This is useful if you have multiple API definitions,
   * e.g. where each has a different domain, with no interaction between endpoints.
   * Otherwise, a single API definition should be used in order to support tag invalidation,
   * among other features
   */
  reducerPath: "splitApi",
  /**
   * A bare bones base query would just be `baseQuery: fetchBaseQuery({ baseUrl: '/' })`
   */
  baseQuery: baseQueryWithRetry,
  /**
   * Tag types must be defined in the original API definition
   * for any tags that would be provided by injected endpoints
   */
  tagTypes: [
    "Items",
    "Submits",
    "Messages",
    "Steps",
    "Users",
    "Chats",
    "Vaults",
    "Assets",
    "Teams",
    "Bookings",
    "Calendar",
    "Me",
    "TeamApplications",
    "MontageUsers",
    "CalendarSync",
    "AccessRequests",
    // Areas of the platform (see platform/features.ts). Everyone's tags are
    // here already, so nobody has to change this list.
    "Settings",
    "Partners",
    "Articles",
    "MaterialRequests",
    "Offers",
    "MaterialLists",
    "Tasks",
    "StepTemplates",
    "ExtraServices",
    "WorkDocuments",
    "HandoverFolder",
    "Equipment",
    "UnreadMessages",
    "ProjectClosing",
    "Invoices",
    "Evaluation",
    "WeeklyCheck",
    "FailureReports",
    "AssistantChats",
    // companies
    "Companies",
    "CompanyLook",
    "CompanyPeople",
    "CompanyAddresses",
    "SupportAccess",
    // builder
    "FeatureStandards",
    "MenuSettings",
    "Services",
    "HomeTiles",
    "CustomFields",
    "Roles",
    "MailTexts",
    "Automations",
    "Processes",
    "SettingsHistory",
    // billing
    "Plans",
    "Subscriptions",
    "Revenue",
    // forms
    "Questionnaires",
    "PvConfigurators",
    // portal
    "SingleSignOn",
    "Assignments",
    "Availability",
    "Qualifications",
    "Settlements",
    "PersonalSettings",
    // daily
    "Contacts",
    "Today",
    "Search",
    "Notifications",
    "Signatures",
    "Payments",
    "Requests",
    // for the end
    "DataExports",
    "HelpRequests",
    "News",
    "LegalTexts",
  ],
  /**
   * This api has endpoints injected in adjacent files,
   * which is why no endpoints are shown below.
   * If you want all endpoints defined in the same file, they could be included here instead
   */
  endpoints: () => ({}),
});

export const enhancedApi = api.enhanceEndpoints({
  endpoints: () => ({
    getPost: () => "test",
  }),
});
