import { type FileLogRow, fileLogUrl } from "../../../storage/fileLog";
import { api } from "./api";

export interface FileLogView {
  rows: FileLogRow[];
  hasMore: boolean;
}

/** For admins; the route checks it. */
export const fileLogApi = api.injectEndpoints({
  endpoints: (build) => ({
    getFileLog: build.query<
      { success: boolean; data: FileLogView },
      Parameters<typeof fileLogUrl>[0]
    >({
      extraOptions: { maxRetries: 1 },
      query: (args) => ({ url: fileLogUrl(args) }),
      // Every file somebody opens is new here.
      keepUnusedDataFor: 0,
    }),
  }),
});

export const { useGetFileLogQuery } = fileLogApi;
