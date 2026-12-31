import type { FieldValue } from "../../../builder/customFields";
import type { ContactDetails } from "../../../daily/contactDetails";
import type {
  ContactImportRow,
  ContactImportState,
  ContactMapping,
} from "../../../daily/contactImport";
import type {
  ErasedContact,
  PrivacyReport,
} from "../../../daily/contactPrivacy";
import type { ContactData, DuplicateReason } from "../../../daily/contacts";
import type {
  ContactListEntry,
  StoredContact,
} from "../../../daily/contactStore";
import type { PriceSourceKey } from "../../../material/priceSource";
import { api } from "./api";
import type { FieldView } from "./customFields";

type Answer<T> = { success: boolean; data: T };

export interface ContactPageData extends StoredContact, ContactDetails {
  name: string;
  mayChange: boolean;
  mayDelete: boolean;
  own: { fields: FieldView[]; values: Record<string, unknown> };
}

export interface ContactsPageData {
  contacts: ContactListEntry[];
  next: string | null;
  tags: string[];
  /** Anfragen that are still being put to their contact. */
  pending: number;
}

export interface DuplicateView {
  reason: DuplicateReason;
  contacts: {
    _id: string;
    name: string;
    emails: string[];
    phones: string[];
    addresses: string[];
  }[];
}

export interface ContactImportRequest {
  kind: PriceSourceKey;
  content: string;
  mapping: ContactMapping;
  tag: string;
  apply: boolean;
}

export interface ContactQuery {
  q: string;
  tag: string;
}

/** „Kontakte“, for who may read every Anfrage. */
export const contactsApi = api.injectEndpoints({
  endpoints: (build) => ({
    /** Pages below each other, `after` is the end of the last one. */
    getContacts: build.query<
      Answer<ContactsPageData>,
      ContactQuery & { after?: string }
    >({
      extraOptions: { maxRetries: 1 },
      query: ({ q, tag, after }) => ({
        url: "dashboard/contacts",
        params: {
          ...(q ? { q } : {}),
          ...(tag ? { tag } : {}),
          ...(after ? { after } : {}),
        },
      }),
      serializeQueryArgs: ({ endpointName, queryArgs: { q, tag } }) =>
        `${endpointName}(${JSON.stringify([q, tag])})`,
      merge: (current, page, { arg }) => {
        if (!arg.after) return page;
        const known = new Set(current.data.contacts.map(({ _id }) => _id));
        current.data.contacts.push(
          ...page.data.contacts.filter(({ _id }) => !known.has(_id))
        );
        current.data.next = page.data.next;
        return current;
      },
      forceRefetch: ({ currentArg, previousArg }) =>
        currentArg?.after !== previousArg?.after,
      providesTags: [{ type: "Contacts", id: "LIST" }],
    }),
    getContact: build.query<Answer<ContactPageData>, string>({
      extraOptions: { maxRetries: 1 },
      query: (id) => ({ url: `dashboard/contacts/${id}` }),
      providesTags: (_result, _error, id) => [{ type: "Contacts", id }],
    }),
    createContact: build.mutation<Answer<{ _id: string }>, ContactData>({
      extraOptions: { maxRetries: 0 },
      query: (body) => ({ url: "dashboard/contacts", method: "POST", body }),
      invalidatesTags: (_result, error) =>
        error ? [] : [{ type: "Contacts", id: "LIST" }],
    }),
    saveContact: build.mutation<
      Answer<void>,
      { id: string; contact: ContactData }
    >({
      extraOptions: { maxRetries: 0 },
      query: ({ id, contact }) => ({
        url: `dashboard/contacts/${id}`,
        method: "PUT",
        body: contact,
      }),
      invalidatesTags: (_result, error) => (error ? [] : ["Contacts"]),
    }),
    saveContactFields: build.mutation<
      Answer<void>,
      { id: string; values: Record<string, FieldValue | null> }
    >({
      extraOptions: { maxRetries: 0 },
      query: ({ id, values }) => ({
        url: `dashboard/contacts/${id}/fields`,
        method: "PUT",
        body: { values },
      }),
      invalidatesTags: (_result, error, { id }) =>
        error ? [] : [{ type: "Contacts", id }],
    }),
    getDuplicates: build.query<
      Answer<{ total: number; groups: DuplicateView[] }>,
      void
    >({
      extraOptions: { maxRetries: 1 },
      query: () => ({ url: "dashboard/contacts/duplicates" }),
      providesTags: [{ type: "Contacts", id: "DUPLICATES" }],
    }),
    keepApart: build.mutation<Answer<void>, string[]>({
      extraOptions: { maxRetries: 0 },
      query: (ids) => ({
        url: "dashboard/contacts/duplicates",
        method: "POST",
        body: { ids },
      }),
      invalidatesTags: (_result, error) =>
        error ? [] : [{ type: "Contacts", id: "DUPLICATES" }],
    }),
    /** `others` go up in this contact, or `undo` is taken out of it again. */
    mergeContacts: build.mutation<
      Answer<void>,
      { id: string } & ({ others: string[] } | { undo: string })
    >({
      extraOptions: { maxRetries: 0 },
      query: ({ id, ...body }) => ({
        url: `dashboard/contacts/${id}/merge`,
        method: "POST",
        body,
      }),
      invalidatesTags: (_result, error) => (error ? [] : ["Contacts"]),
    }),
    importContacts: build.mutation<
      Answer<{
        rows: ContactImportRow[];
        applied:
          | (Record<ContactImportState, number> & {
              created: number;
              added: number;
            })
          | null;
      }>,
      ContactImportRequest
    >({
      extraOptions: { maxRetries: 0 },
      query: (body) => ({
        url: "dashboard/contacts/import",
        method: "POST",
        body,
      }),
      invalidatesTags: (result) => (result?.data.applied ? ["Contacts"] : []),
    }),
    getContactPrivacy: build.query<Answer<PrivacyReport>, string>({
      extraOptions: { maxRetries: 1 },
      query: (id) => ({ url: `dashboard/contacts/${id}/privacy` }),
      providesTags: (_result, _error, id) => [{ type: "Contacts", id }],
    }),
    forgetContact: build.mutation<
      Answer<ErasedContact>,
      { id: string; withProjects: boolean }
    >({
      extraOptions: { maxRetries: 0 },
      query: ({ id, withProjects }) => ({
        url: `dashboard/contacts/${id}/privacy`,
        method: "DELETE",
        body: { withProjects },
      }),
      invalidatesTags: (_result, error) =>
        error
          ? []
          : [
              { type: "Contacts", id: "LIST" },
              { type: "Contacts", id: "DUPLICATES" },
              { type: "Submits", id: "LIST" },
            ],
    }),
  }),
});

export const {
  useGetContactsQuery,
  useGetContactQuery,
  useCreateContactMutation,
  useSaveContactMutation,
  useSaveContactFieldsMutation,
  useGetDuplicatesQuery,
  useKeepApartMutation,
  useMergeContactsMutation,
  useImportContactsMutation,
  useGetContactPrivacyQuery,
  useForgetContactMutation,
} = contactsApi;
