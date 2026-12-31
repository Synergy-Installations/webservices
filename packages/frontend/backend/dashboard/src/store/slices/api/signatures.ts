import type {
  Acceptance,
  AcceptanceInput,
} from "../../../documents/acceptance";
import type {
  Signature,
  SignatureSide,
  SignedContent,
  SignedKind,
  SignedRow,
} from "../../../documents/signatures";
import { api } from "./api";

export type AcceptanceRow = Omit<
  Acceptance,
  "submitId" | "createdBy" | "signedAt"
> & { mayDelete: boolean };

export interface SignaturesView {
  /** Office and Monteur; customers only see what they signed. */
  mayWrite: boolean;
  signed: SignedRow[];
  drafts: AcceptanceRow[];
  /** What a new Abnahmeprotokoll begins with. */
  start: AcceptanceInput | null;
  defectDays?: number;
  /** After saving: the Abnahmeprotokoll it was. */
  acceptanceId?: string;
  /** After signing. */
  signedId?: string;
  tasks?: number;
  problems?: string[];
}

export interface SigningView {
  kind: SignedKind;
  itemId: string;
  content: SignedContent;
  hash: string;
  names: Record<SignatureSide, string>;
  place: string;
  sides: SignatureSide[];
}

type Answer<T> = { success: boolean; data: T };
type About = { submitId: string; kind: SignedKind; itemId: string };

const url = (submitId: string, rest = "") =>
  `dashboard/submits/${submitId}/signatures${rest}`;

/** Address of the PDF, for a link in a new tab. */
export const signedPdfUrl = (submitId: string, signedId: string): string =>
  `/api/${url(submitId, `/${signedId}/pdf`)}`;

const extraOptions = { maxRetries: 0 };

/** „Unterschrift am Handy“; the routes check the rights. */
export const signaturesApi = api.injectEndpoints({
  endpoints: (build) => {
    const all = (submitId: string) =>
      [{ type: "Signatures", id: submitId }] as const;
    return {
      getSignatures: build.query<Answer<SignaturesView>, string>({
        extraOptions: { maxRetries: 1 },
        query: (submitId) => ({ url: url(submitId) }),
        providesTags: (_result, _error, submitId) => all(submitId),
      }),
      saveAcceptance: build.mutation<
        Answer<SignaturesView>,
        {
          submitId: string;
          /** Without: a new one. */
          acceptanceId?: string;
          input: AcceptanceInput & { revision?: number };
        }
      >({
        extraOptions,
        query: ({ submitId, acceptanceId, input }) => ({
          url: url(
            submitId,
            acceptanceId ? `/acceptances/${acceptanceId}` : "/acceptances"
          ),
          method: acceptanceId ? "PUT" : "POST",
          body: input,
        }),
        invalidatesTags: (result, _error, { submitId }) =>
          result ? all(submitId) : [],
      }),
      deleteAcceptance: build.mutation<
        Answer<SignaturesView>,
        { submitId: string; acceptanceId: string }
      >({
        extraOptions,
        query: ({ submitId, acceptanceId }) => ({
          url: url(submitId, `/acceptances/${acceptanceId}`),
          method: "DELETE",
        }),
        invalidatesTags: (result, _error, { submitId }) =>
          result ? all(submitId) : [],
      }),
      /** Exactly what will be signed. */
      getSigning: build.query<Answer<SigningView>, About>({
        extraOptions: { maxRetries: 1 },
        query: ({ submitId, kind, itemId }) => ({
          url: url(submitId, `/sign?kind=${kind}&item=${itemId}`),
        }),
        keepUnusedDataFor: 0,
      }),
      sign: build.mutation<
        Answer<SignaturesView>,
        About & { hash: string; place: string; signatures: Signature[] }
      >({
        extraOptions,
        query: ({ submitId, itemId, ...body }) => ({
          url: url(submitId, "/sign"),
          method: "POST",
          body: { ...body, item: itemId },
        }),
        invalidatesTags: (result, _error, { submitId }) =>
          result
            ? [
                ...all(submitId),
                { type: "HandoverFolder", id: submitId },
                { type: "ExtraServices", id: submitId },
                "Tasks",
                "Today",
              ]
            : [],
      }),
      sendSigned: build.mutation<
        Answer<SignaturesView>,
        { submitId: string; signedId: string }
      >({
        extraOptions,
        query: ({ submitId, signedId }) => ({
          url: url(submitId, `/${signedId}/send`),
          method: "POST",
        }),
        invalidatesTags: (result, _error, { submitId }) =>
          result
            ? [...all(submitId), { type: "HandoverFolder", id: submitId }]
            : [],
      }),
    };
  },
});

export const {
  useGetSignaturesQuery,
  useSaveAcceptanceMutation,
  useDeleteAcceptanceMutation,
  useGetSigningQuery,
  useSignMutation,
  useSendSignedMutation,
} = signaturesApi;
