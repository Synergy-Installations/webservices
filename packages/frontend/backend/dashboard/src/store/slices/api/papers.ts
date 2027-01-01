import type {
  HandoverGroup,
  HandoverGroupView,
  HandoverItem,
} from "../../../documents/handover";
import type { PaperKind } from "../../../documents/paperKinds";
import type { PaperOverview, PaperPhoto } from "../../../documents/papers";
import type { PaperService } from "../../../documents/serviceSheets";
import type { ProjectFile } from "../../../documents/projectFiles";
import type { ReleaseState } from "../../../platform/release";
import { api } from "./api";

interface Rights {
  mayManage: boolean;
  mayRelease: boolean;
}

export interface PapersView extends Rights {
  papers: PaperOverview[];
}

export interface PaperView extends Rights {
  _id: string;
  kind: PaperKind;
  /** Only with other services than Photovoltaik. */
  services?: PaperService[];
  values: Record<string, string>;
  photos: PaperPhoto[];
  revision: number;
  state: ReleaseState;
  version: number;
  releasedAt: string | null;
  /** The rest only for a draft and whoever may write it. */
  questions?: string[];
  /** What the project knows by now, by field. */
  suggested?: Record<string, string>;
  /** Photos to choose from. */
  files?: ProjectFile[];
}

export type HandoverFile = ProjectFile & { guess: HandoverGroup };

export interface HandoverView extends Partial<Rights> {
  isShared: boolean;
  sharedAt: string | null;
  groups: HandoverGroupView[];
  /** The rest only for the office. */
  revision?: number;
  /** Files in the folder this user may not see. */
  hidden?: number;
  files?: HandoverFile[];
}

type Answer<T> = { success: boolean; data: T };
type PaperRef = { submitId: string; paperId: string };

const extraOptions = { maxRetries: 0 };
const url = (submitId: string, rest: string) =>
  `dashboard/submits/${submitId}/${rest}`;

/** Address of the PDF, for a link in a new tab. */
export const paperPdfUrl = ({ submitId, paperId }: PaperRef): string =>
  `/api/${url(submitId, `papers/${paperId}/pdf`)}`;
export const handoverPdfUrl = (submitId: string): string =>
  `/api/${url(submitId, "handover/pdf")}`;
/** The whole Abschlussmappe as one file. */
export const handoverZipUrl = (submitId: string): string =>
  `/api/${url(submitId, "handover/zip")}`;

/** Papers for the site and the Abschlussmappe; the routes check the rights. */
export const papersApi = api.injectEndpoints({
  endpoints: (build) => {
    const list = (submitId: string) =>
      [{ type: "WorkDocuments", id: submitId }] as const;
    const folder = (submitId: string) =>
      [{ type: "HandoverFolder", id: submitId }] as const;
    /** The answer is the whole view, so it need not be loaded again. */
    const showAnswerIn =
      (name: "getPapers" | "getHandover") =>
      async (
        { submitId }: { submitId: string },
        {
          dispatch,
          queryFulfilled,
        }: {
          dispatch: (action: any) => unknown;
          queryFulfilled: Promise<{ data: any }>;
        }
      ): Promise<void> => {
        try {
          const { data } = await queryFulfilled;
          dispatch(papersApi.util.updateQueryData(name, submitId, () => data));
        } catch {
          // The page says so.
        }
      };
    return {
      getPapers: build.query<Answer<PapersView>, string>({
        extraOptions: { maxRetries: 1 },
        query: (submitId) => ({ url: url(submitId, "papers") }),
        providesTags: (_result, _error, submitId) => list(submitId),
      }),
      getPaper: build.query<Answer<PaperView>, PaperRef>({
        extraOptions: { maxRetries: 1 },
        query: ({ submitId, paperId }) => ({
          url: url(submitId, `papers/${paperId}`),
        }),
        // Whoever opens it again writes on from the newest state.
        keepUnusedDataFor: 0,
      }),
      /** The draft of this kind, or a new one. */
      openPaper: build.mutation<
        Answer<PaperView>,
        { submitId: string; kind: PaperKind }
      >({
        extraOptions,
        query: ({ submitId, kind }) => ({
          url: url(submitId, "papers"),
          method: "POST",
          body: { kind },
        }),
        invalidatesTags: (result, _error, { submitId }) =>
          result ? list(submitId) : [],
      }),
      savePaper: build.mutation<
        Answer<PaperView>,
        PaperRef & {
          revision: number;
          values: Record<string, string>;
          photos: { filePath: string; caption: string; section: string }[];
          questions: string[];
        }
      >({
        extraOptions,
        query: ({ submitId, paperId, ...body }) => ({
          url: url(submitId, `papers/${paperId}`),
          method: "PATCH",
          body,
        }),
        invalidatesTags: (result, _error, { submitId }) =>
          result ? list(submitId) : [],
      }),
      /** Claude fills in empty texts; saved as a draft. */
      draftPaper: build.mutation<Answer<PaperView>, PaperRef>({
        extraOptions,
        query: ({ submitId, paperId }) => ({
          url: url(submitId, `papers/${paperId}/draft`),
          method: "POST",
        }),
        invalidatesTags: (result, _error, { submitId }) =>
          result ? list(submitId) : [],
      }),
      decidePaper: build.mutation<
        Answer<PapersView>,
        PaperRef & { revision: number; action: "release" | "withdraw" }
      >({
        extraOptions,
        query: ({ submitId, paperId, ...body }) => ({
          url: url(submitId, `papers/${paperId}`),
          method: "PATCH",
          body,
        }),
        // Its PDF can go into the Abschlussmappe.
        invalidatesTags: (result, _error, { submitId }) =>
          result ? folder(submitId) : [],
        onQueryStarted: showAnswerIn("getPapers"),
      }),
      deletePaper: build.mutation<Answer<PapersView>, PaperRef>({
        extraOptions,
        query: ({ submitId, paperId }) => ({
          url: url(submitId, `papers/${paperId}`),
          method: "DELETE",
        }),
        onQueryStarted: showAnswerIn("getPapers"),
      }),
      getHandover: build.query<Answer<HandoverView>, string>({
        extraOptions: { maxRetries: 1 },
        query: (submitId) => ({ url: url(submitId, "handover") }),
        providesTags: (_result, _error, submitId) => folder(submitId),
      }),
      saveHandover: build.mutation<
        Answer<HandoverView>,
        { submitId: string; revision: number; items: HandoverItem[] }
      >({
        extraOptions,
        query: ({ submitId, ...body }) => ({
          url: url(submitId, "handover"),
          method: "PUT",
          body,
        }),
        onQueryStarted: showAnswerIn("getHandover"),
      }),
      decideHandover: build.mutation<
        Answer<HandoverView>,
        { submitId: string; revision: number; action: "release" | "withdraw" }
      >({
        extraOptions,
        query: ({ submitId, ...body }) => ({
          url: url(submitId, "handover"),
          method: "PATCH",
          body,
        }),
        onQueryStarted: showAnswerIn("getHandover"),
      }),
    };
  },
});

export const {
  useGetPapersQuery,
  useGetPaperQuery,
  useOpenPaperMutation,
  useSavePaperMutation,
  useDraftPaperMutation,
  useDecidePaperMutation,
  useDeletePaperMutation,
  useGetHandoverQuery,
  useSaveHandoverMutation,
  useDecideHandoverMutation,
} = papersApi;
