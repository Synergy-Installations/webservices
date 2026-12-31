import type {
  Metadata,
  SignInProvider,
  SignInRulesInput,
  SignInView,
} from "../../../portal/signInRules";
import { api } from "./api";

type Answer = { success: boolean; data: SignInView };

/** What is refused stays refused; making something twice would be worse. */
const once = { maxRetries: 0 };
const URL = "dashboard/settings/sign-in";
const HERE = { type: "SingleSignOn", id: "HERE" } as const;

/** „Anmelden mit dem Firmenkonto“, for admins of the company. */
export const companySignInApi = api.injectEndpoints({
  endpoints: (build) => ({
    getCompanySignIn: build.query<Answer, void>({
      query: () => ({ url: URL }),
      providesTags: [HERE],
    }),
    continueCompanySignIn: build.mutation<
      Answer,
      | { action: "domain"; domain: string }
      | { action: "check" | "activate" | "pause" }
      | { action: "provider"; provider: SignInProvider }
      | ({ action: "metadata" } & Metadata)
    >({
      extraOptions: once,
      query: (body) => ({ url: URL, method: "POST", body }),
      invalidatesTags: (_result, error) => (error ? [] : [HERE]),
    }),
    saveCompanySignIn: build.mutation<Answer, SignInRulesInput>({
      extraOptions: once,
      query: (body) => ({ url: URL, method: "PUT", body }),
      invalidatesTags: (_result, error) => (error ? [] : [HERE]),
    }),
    endCompanySignIn: build.mutation<Answer, void>({
      extraOptions: once,
      query: () => ({ url: URL, method: "DELETE" }),
      invalidatesTags: (_result, error) => (error ? [] : [HERE]),
    }),
  }),
});

export const {
  useGetCompanySignInQuery,
  useContinueCompanySignInMutation,
  useSaveCompanySignInMutation,
  useEndCompanySignInMutation,
} = companySignInApi;
