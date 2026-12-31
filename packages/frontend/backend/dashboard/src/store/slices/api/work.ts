import type { OrderRole } from "../../../auth/access";
import type { StoredFile } from "../../../auth/submitInput";
import type {
  ExtraAction,
  ExtraService,
  ExtraServiceInput,
} from "../../../orders/extraServices";
import type { WorkTimeInput } from "../../../orders/workTime";
import { api } from "./api";

/** What is missing, this user may not see. */
export type ExtraServiceRow = ExtraServiceInput &
  Pick<ExtraService, "_id" | "photos" | "sharedAt" | "confirmed"> &
  Partial<Pick<ExtraService, "state" | "reason" | "price">> & {
    mayEdit: boolean;
    createdByName?: string | null;
    /** For a customer: agreed already, a second person has to. */
    needsSecond?: boolean;
    isMine?: boolean;
  };

export type WorkTimeRow = WorkTimeInput & {
  _id: string;
  mayEdit: boolean;
  createdByName: string | null;
};

export interface WorkView {
  role: OrderRole;
  /** May check entries and show them to the customer. */
  mayManage: boolean;
  /** May also enter a price. */
  mayPrice: boolean;
  services: ExtraServiceRow[];
  times: WorkTimeRow[];
}

type Answer = { success: boolean; data: WorkView };

/** As typed into the form; the route checks and converts. */
export type Typed<T> = { [Key in keyof T]: T[Key] | string };

const extraOptions = { maxRetries: 0 };

/** Zusatzleistungen and hours of an Anfrage; the routes check the rights. */
export const workApi = api.injectEndpoints({
  endpoints: (build) => {
    /** Every answer is the whole page, so nothing has to be loaded again. */
    const onQueryStarted = async (
      { submitId }: { submitId: string },
      {
        dispatch,
        queryFulfilled,
      }: {
        dispatch: (action: any) => unknown;
        queryFulfilled: Promise<{ data: Answer }>;
      }
    ): Promise<void> => {
      try {
        const { data } = await queryFulfilled;
        dispatch(workApi.util.updateQueryData("getWork", submitId, () => data));
      } catch {
        // The page says so.
      }
    };
    const url = (submitId: string, rest: string) =>
      `dashboard/submits/${submitId}/${rest}`;
    return {
      getWork: build.query<Answer, string>({
        extraOptions: { maxRetries: 1 },
        query: (submitId) => ({ url: url(submitId, "work") }),
        providesTags: (_result, _error, submitId) => [
          { type: "ExtraServices", id: submitId },
        ],
      }),
      addExtraService: build.mutation<
        Answer,
        {
          submitId: string;
          input: Typed<ExtraServiceInput> & { photos: StoredFile[] };
        }
      >({
        extraOptions,
        query: ({ submitId, input }) => ({
          url: url(submitId, "extra-services"),
          method: "POST",
          body: input,
        }),
        onQueryStarted,
      }),
      changeExtraService: build.mutation<
        Answer,
        {
          submitId: string;
          serviceId: string;
          change:
            | (Typed<ExtraServiceInput> & { photos: StoredFile[] })
            | {
                action: ExtraAction;
                reason?: string;
                price?: { euro: string; assumed: boolean };
              };
        }
      >({
        extraOptions,
        query: ({ submitId, serviceId, change }) => ({
          url: url(submitId, `extra-services/${serviceId}`),
          method: "PATCH",
          body: change,
        }),
        onQueryStarted,
      }),
      deleteExtraService: build.mutation<
        Answer,
        { submitId: string; serviceId: string }
      >({
        extraOptions,
        query: ({ submitId, serviceId }) => ({
          url: url(submitId, `extra-services/${serviceId}`),
          method: "DELETE",
        }),
        onQueryStarted,
      }),
      addWorkTime: build.mutation<
        Answer,
        { submitId: string; input: Typed<WorkTimeInput> }
      >({
        extraOptions,
        query: ({ submitId, input }) => ({
          url: url(submitId, "work-times"),
          method: "POST",
          body: input,
        }),
        onQueryStarted,
      }),
      changeWorkTime: build.mutation<
        Answer,
        { submitId: string; timeId: string; input: Typed<WorkTimeInput> }
      >({
        extraOptions,
        query: ({ submitId, timeId, input }) => ({
          url: url(submitId, `work-times/${timeId}`),
          method: "PATCH",
          body: input,
        }),
        onQueryStarted,
      }),
      deleteWorkTime: build.mutation<
        Answer,
        { submitId: string; timeId: string }
      >({
        extraOptions,
        query: ({ submitId, timeId }) => ({
          url: url(submitId, `work-times/${timeId}`),
          method: "DELETE",
        }),
        onQueryStarted,
      }),
    };
  },
});

export const {
  useGetWorkQuery,
  useAddExtraServiceMutation,
  useChangeExtraServiceMutation,
  useDeleteExtraServiceMutation,
  useAddWorkTimeMutation,
  useChangeWorkTimeMutation,
  useDeleteWorkTimeMutation,
} = workApi;
