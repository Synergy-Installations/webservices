import type { ImportUpload } from "../../../dataImport/importRuns";
import type {
  ImportListEntry,
  ImportPreview,
  ImportRunView,
  RowChoice,
  RowState,
  TableOptions,
  UndoPreview,
  WordAnswers,
} from "../../../dataImport/run";
import { isWorking } from "../../../dataImport/run";
import type { Mapping } from "../../../dataImport/mapping";
import type { ImportTarget } from "../../../dataImport/targets";
import { api } from "./api";

type Answer<T> = { success: boolean; data: T };

const IMPORTS = "dashboard/imports";
const once = { maxRetries: 0 };

export interface ImportsPage {
  runs: ImportListEntry[];
  /** What this company can take over. */
  targets: ImportTarget[];
  /** Claude may read PDF and photos. */
  hasReading: boolean;
}

export interface TableChange {
  isOn?: boolean;
  targets?: ImportTarget[];
  mapping?: Mapping;
  options?: Partial<TableOptions>;
  words?: WordAnswers;
}

export type ImportStep =
  | { do: "arrived" }
  | { do: "read"; readings: Record<string, ImportTarget[]> }
  | { do: "apply" }
  | { do: "resume" };

/** For links and `useDownload`; the routes ask for the login themselves. */
export const importUrls = {
  file: (id: string, index: number) =>
    `/api/${IMPORTS}/${id}/file?index=${index}`,
  problems: (id: string) => `/api/${IMPORTS}/${id}/problems`,
  template: (target: ImportTarget) => `/api/${IMPORTS}/templates/${target}`,
};

/** Everything an import can have filled. */
const FILLED = [
  "Submits",
  "Steps",
  "Contacts",
  "Articles",
  "Tasks",
  "Bookings",
  "Calendar",
  "Invoices",
  "Payments",
  "Today",
  "Search",
] as const;

const tagsOf = (id: string) => [
  { type: "Imports" as const, id },
  { type: "Imports" as const, id: "LIST" },
];
const rowsOf = (id: string) => ({ type: "Imports" as const, id: `rows:${id}` });

/** Once it is through, the lists of the company are others. */
const afterWork = (id: string, run: ImportRunView | undefined) => [
  ...tagsOf(id),
  ...(run && !isWorking(run.state) ? [rowsOf(id), ...FILLED] : []),
];

export const importsApi = api.injectEndpoints({
  endpoints: (build) => ({
    getImports: build.query<Answer<ImportsPage>, void>({
      query: () => ({ url: IMPORTS }),
      providesTags: [{ type: "Imports", id: "LIST" }],
    }),
    getImport: build.query<Answer<ImportRunView>, string>({
      query: (id) => ({ url: `${IMPORTS}/${id}` }),
      providesTags: (_answer, _error, id) => [{ type: "Imports", id }],
    }),
    startImport: build.mutation<
      Answer<{ id: string; uploads: ImportUpload[] }>,
      { files: { name: string; size: number; type: string }[] }
    >({
      extraOptions: once,
      query: (body) => ({ url: IMPORTS, method: "POST", body }),
    }),
    tellImport: build.mutation<
      Answer<ImportRunView>,
      { id: string; step: ImportStep }
    >({
      extraOptions: once,
      query: ({ id, step }) => ({
        url: `${IMPORTS}/${id}`,
        method: "POST",
        body: step,
      }),
      invalidatesTags: (_answer, _error, { id }) => tagsOf(id),
    }),
    /** Does the next piece while the page is open. */
    workOnImport: build.mutation<Answer<ImportRunView>, string>({
      extraOptions: once,
      query: (id) => ({
        url: `${IMPORTS}/${id}/work`,
        method: "POST",
        body: {},
      }),
      invalidatesTags: (answer, _error, id) => afterWork(id, answer?.data),
    }),
    discardImport: build.mutation<Answer<undefined>, string>({
      extraOptions: once,
      query: (id) => ({ url: `${IMPORTS}/${id}`, method: "DELETE" }),
      invalidatesTags: [{ type: "Imports", id: "LIST" }],
    }),
    changeImportTable: build.mutation<
      Answer<ImportRunView>,
      { id: string; table: string; change: TableChange }
    >({
      extraOptions: once,
      query: ({ id, table, change }) => ({
        url: `${IMPORTS}/${id}/tables/${table}`,
        method: "PATCH",
        body: change,
      }),
      invalidatesTags: (_answer, error, { id }) =>
        error ? [{ type: "Imports", id }] : [...tagsOf(id), rowsOf(id)],
    }),
    getImportRows: build.query<
      Answer<ImportPreview>,
      { id: string; table: string; state: RowState | ""; page: number }
    >({
      query: ({ id, ...params }) => ({ url: `${IMPORTS}/${id}/rows`, params }),
      providesTags: (_answer, _error, { id }) => [rowsOf(id)],
    }),
    changeImportRow: build.mutation<
      Answer<undefined>,
      {
        id: string;
        table: string;
        row: number;
        cells?: Record<number, string>;
        /** Null: as suggested again. */
        choice?: RowChoice | null;
        project?: string | null;
      }
    >({
      extraOptions: once,
      query: ({ id, ...body }) => ({
        url: `${IMPORTS}/${id}/rows`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: (_answer, _error, { id }) => [
        rowsOf(id),
        { type: "Imports", id },
      ],
    }),
    getImportUndo: build.query<Answer<UndoPreview>, string>({
      query: (id) => ({ url: `${IMPORTS}/${id}/undo` }),
      // What was changed since has to be as of now.
      keepUnusedDataFor: 0,
    }),
    undoImport: build.mutation<
      Answer<ImportRunView>,
      { id: string; withChanged: boolean }
    >({
      extraOptions: once,
      query: ({ id, withChanged }) => ({
        url: `${IMPORTS}/${id}/undo`,
        method: "POST",
        body: { withChanged },
      }),
      invalidatesTags: (_answer, _error, { id }) => tagsOf(id),
    }),
  }),
});

export const {
  useGetImportsQuery,
  useGetImportQuery,
  useStartImportMutation,
  useTellImportMutation,
  useWorkOnImportMutation,
  useDiscardImportMutation,
  useChangeImportTableMutation,
  useGetImportRowsQuery,
  useChangeImportRowMutation,
  useGetImportUndoQuery,
  useUndoImportMutation,
} = importsApi;
