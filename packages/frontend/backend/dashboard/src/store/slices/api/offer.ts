import type {
  MaterialRequest,
  RequestLine,
  RequestText,
} from "../../../material/materialRequest";
import type { MaterialLine } from "../../../material/billOfMaterials";
import type { CalculationInput } from "../../../offers/calculation";
import type { CustomerOffer, GoneOffer } from "../../../offers/customerView";
import type { Offer, OfferErrors } from "../../../offers/offer";
import type { OfferSummary } from "../../../offers/offerSummary";
import { api } from "./api";

type Answer<T> = { success: boolean; data: T };

export interface OfficeOffers {
  view: "office";
  /** All versions, the newest first. */
  offers: Offer[];
  acceptOnline: boolean;
  /** What the Anfrage already says. */
  start: { calculation: CalculationInput; recipient: string };
  customerEmail: string | null;
  /** The Firmendaten are empty: the PDF would have no letterhead. */
  companyMissing: boolean;
}
export interface CustomerOffers {
  view: "customer";
  offers: CustomerOffer[];
  gone: GoneOffer[];
}

/** What a refused request says: a sentence, and one for each wrong field. */
export interface OfferProblem {
  error: string;
  code?: string;
  fields?: OfferErrors;
}

export type OfferAction =
  | { action: "release"; revision: number; send: boolean }
  | { action: "recalculate"; revision: number; calculation: unknown }
  | {
      action:
        | "send"
        | "markSent"
        | "withdraw"
        | "hold"
        | "resume"
        | "newVersion"
        | "clearAnswer";
    };

export interface DraftMessage {
  _id: string;
  text: string;
  fromOffice: boolean;
  createdAt: string;
}

export type RequestAction =
  | { action: "release"; revision: number; confirmed: boolean }
  | { action: "send" | "markSent" }
  | {
      action: "answer";
      asOf: string;
      note: string;
      prices: Record<string, string>;
    };

type OfOffer = { submitId: string; offerId: string };
type OfRequest = { submitId: string; requestId: string };

const offersUrl = (submitId: string) => `dashboard/submits/${submitId}/offers`;
const requestsUrl = (submitId: string) =>
  `dashboard/submits/${submitId}/material-requests`;

/**
 * Puts the answer of a change into the list at once, so that the next step
 * starts from it. The list is loaded again all the same: a release also
 * changes older versions.
 */
async function remember(
  submitId: string,
  queryFulfilled: Promise<{ data: Answer<Offer | { offer: unknown } | null> }>,
  dispatch: (action: any) => unknown
): Promise<void> {
  try {
    const { data } = (await queryFulfilled).data;
    const offer = (data && "offer" in data ? data.offer : data) as Offer | null;
    // The customer gets a different kind of offer: it has no content.
    if (!offer?.content) return;
    dispatch(
      offerApi.util.updateQueryData("getSubmitOffers", { submitId }, (list) => {
        if (list.data.view !== "office") return;
        const { offers } = list.data;
        const index = offers.findIndex(({ _id }) => _id === offer._id);
        if (index < 0) offers.unshift(offer);
        else offers[index] = offer;
      })
    );
  } catch {
    // The page says so.
  }
}

/** A click on „Speichern“ or „Senden“ is never repeated by itself. */
const once = { maxRetries: 0 };

export const offerApi = api.injectEndpoints({
  endpoints: (build) => ({
    /** All open offers, for the menu page. */
    getOffers: build.query<Answer<OfferSummary[]>, void>({
      extraOptions: { maxRetries: 1 },
      query: () => ({ url: "dashboard/offers" }),
      providesTags: [{ type: "Offers", id: "LIST" }],
    }),
    getSubmitOffers: build.query<
      Answer<OfficeOffers | CustomerOffers>,
      { submitId: string }
    >({
      extraOptions: { maxRetries: 1 },
      query: ({ submitId }) => ({ url: offersUrl(submitId) }),
      providesTags: (_result, _error, { submitId }) => [
        { type: "Offers", id: submitId },
      ],
    }),
    createOffer: build.mutation<
      Answer<Offer>,
      { submitId: string } & (
        | { from: "calculation"; calculation: unknown }
        | { from: "empty" }
        | { from: "copy"; offerId: string }
      )
    >({
      extraOptions: once,
      query: ({ submitId, ...body }) => ({
        url: offersUrl(submitId),
        method: "POST",
        body,
      }),
      onQueryStarted: ({ submitId }, { dispatch, queryFulfilled }) =>
        remember(submitId, queryFulfilled, dispatch),
      invalidatesTags: ["Offers"],
    }),
    getDraftMessages: build.query<Answer<DraftMessage[]>, { submitId: string }>(
      {
        extraOptions: { maxRetries: 1 },
        query: ({ submitId }) => ({ url: `${offersUrl(submitId)}/draft` }),
        keepUnusedDataFor: 0,
      }
    ),
    draftOfferWithClaude: build.mutation<
      Answer<Offer>,
      { submitId: string; messageIds: string[] }
    >({
      extraOptions: once,
      query: ({ submitId, messageIds }) => ({
        url: `${offersUrl(submitId)}/draft`,
        method: "POST",
        body: { messageIds },
      }),
      onQueryStarted: ({ submitId }, { dispatch, queryFulfilled }) =>
        remember(submitId, queryFulfilled, dispatch),
      invalidatesTags: ["Offers"],
    }),
    saveOffer: build.mutation<
      Answer<Offer>,
      OfOffer & { revision: number; content: unknown }
    >({
      extraOptions: once,
      query: ({ submitId, offerId, ...body }) => ({
        url: `${offersUrl(submitId)}/${offerId}`,
        method: "PUT",
        body,
      }),
      onQueryStarted: ({ submitId }, { dispatch, queryFulfilled }) =>
        remember(submitId, queryFulfilled, dispatch),
      invalidatesTags: ["Offers"],
    }),
    deleteOffer: build.mutation<Answer<null>, OfOffer>({
      extraOptions: once,
      query: ({ submitId, offerId }) => ({
        url: `${offersUrl(submitId)}/${offerId}`,
        method: "DELETE",
      }),
      invalidatesTags: ["Offers"],
    }),
    runOfferAction: build.mutation<
      Answer<{ offer: Offer; problem: string | null }>,
      OfOffer & OfferAction
    >({
      extraOptions: once,
      query: ({ submitId, offerId, ...body }) => ({
        url: `${offersUrl(submitId)}/${offerId}/action`,
        method: "POST",
        body,
      }),
      onQueryStarted: ({ submitId }, { dispatch, queryFulfilled }) =>
        remember(submitId, queryFulfilled, dispatch),
      // The PDF is a file of the Anfrage.
      invalidatesTags: ["Offers", "Vaults", "Assets"],
    }),
    answerOffer: build.mutation<
      Answer<{ offer: Offer | CustomerOffer; isWaiting?: true }>,
      OfOffer & {
        accepted: boolean;
        name: string;
        reason: string;
        version: number;
        binding?: boolean;
      }
    >({
      extraOptions: once,
      query: ({ submitId, offerId, ...body }) => ({
        url: `${offersUrl(submitId)}/${offerId}/answer`,
        method: "POST",
        body,
      }),
      onQueryStarted: ({ submitId }, { dispatch, queryFulfilled }) =>
        remember(submitId, queryFulfilled, dispatch),
      invalidatesTags: ["Offers"],
    }),

    getMaterialRequests: build.query<
      Answer<{
        requests: MaterialRequest[];
        /** Postal code and town, for „Lieferort“. */
        place: string;
        /** The Stückliste of the Anfrage. */
        material: (MaterialLine & { _id: string })[];
      }>,
      { submitId: string }
    >({
      extraOptions: { maxRetries: 1 },
      query: ({ submitId }) => ({ url: requestsUrl(submitId) }),
      providesTags: (_result, _error, { submitId }) => [
        { type: "MaterialRequests", id: submitId },
      ],
    }),
    createMaterialRequests: build.mutation<
      Answer<MaterialRequest[]>,
      { submitId: string; lines: RequestLine[]; partnerIds: string[] }
    >({
      extraOptions: once,
      query: ({ submitId, ...body }) => ({
        url: requestsUrl(submitId),
        method: "POST",
        body,
      }),
      invalidatesTags: ["MaterialRequests"],
    }),
    saveMaterialRequest: build.mutation<
      Answer<MaterialRequest>,
      OfRequest & {
        revision: number;
        lines: unknown[];
        text: RequestText;
      }
    >({
      extraOptions: once,
      query: ({ submitId, requestId, ...body }) => ({
        url: `${requestsUrl(submitId)}/${requestId}`,
        method: "PUT",
        body,
      }),
      invalidatesTags: ["MaterialRequests"],
    }),
    deleteMaterialRequest: build.mutation<Answer<null>, OfRequest>({
      extraOptions: once,
      query: ({ submitId, requestId }) => ({
        url: `${requestsUrl(submitId)}/${requestId}`,
        method: "DELETE",
      }),
      invalidatesTags: ["MaterialRequests"],
    }),
    runRequestAction: build.mutation<
      Answer<MaterialRequest> & { pricesEntered?: number },
      OfRequest & RequestAction
    >({
      extraOptions: once,
      query: ({ submitId, requestId, ...body }) => ({
        url: `${requestsUrl(submitId)}/${requestId}/action`,
        method: "POST",
        body,
      }),
      // An answer becomes prices.
      invalidatesTags: ["MaterialRequests", "Articles"],
    }),
  }),
});

export const {
  useGetOffersQuery,
  useGetSubmitOffersQuery,
  useCreateOfferMutation,
  useGetDraftMessagesQuery,
  useDraftOfferWithClaudeMutation,
  useSaveOfferMutation,
  useDeleteOfferMutation,
  useRunOfferActionMutation,
  useAnswerOfferMutation,
  useGetMaterialRequestsQuery,
  useCreateMaterialRequestsMutation,
  useSaveMaterialRequestMutation,
  useDeleteMaterialRequestMutation,
  useRunRequestActionMutation,
} = offerApi;
