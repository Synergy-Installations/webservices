import type { ListedMaterial } from "../../../material/materialListStore";
import type { MaterialStatus } from "../../../material/materialStatus";
import type { MaterialService } from "../../../material/serviceMaterial";
import { api } from "./api";

/** Where a line comes from is only sent to who writes the list. */
export type MaterialRow = Pick<
  ListedMaterial,
  | "_id"
  | "name"
  | "quantity"
  | "unit"
  | "state"
  | "installed"
  | "dealer"
  | "note"
  | "service"
> &
  Partial<Pick<ListedMaterial, "source" | "assumed" | "asOf">>;

export interface MaterialListView {
  mayManage: boolean;
  lines: MaterialRow[];
  /** To choose from. */
  dealers: string[];
  /** Lines the accepted offer has and the list has not. */
  fromOffer: number;
  /**
   * Only in a project with other „Leistungen“ than Photovoltaik. `usual` is
   * only sent to who writes the list.
   */
  services?: (Omit<MaterialService, "usual"> &
    Partial<Pick<MaterialService, "usual">>)[];
}

type Answer = { success: boolean; data: MaterialListView };

export type MaterialInput = Pick<
  MaterialRow,
  "name" | "unit" | "dealer" | "note" | "service"
> & { quantity: number | string };

const extraOptions = { maxRetries: 0 };

/** The material list of an Anfrage. The routes check who may do what. */
export const materialListApi = api.injectEndpoints({
  endpoints: (build) => {
    /** The answer is the whole list, so nothing has to be loaded again. */
    const keep = async (
      submitId: string,
      dispatch: (action: any) => unknown,
      queryFulfilled: Promise<{ data: Answer }>
    ): Promise<boolean> => {
      try {
        const { data } = await queryFulfilled;
        dispatch(
          materialListApi.util.updateQueryData(
            "getMaterialList",
            submitId,
            () => data
          )
        );
        return true;
      } catch {
        return false;
      }
    };
    return {
      getMaterialList: build.query<Answer, string>({
        extraOptions: { maxRetries: 1 },
        query: (submitId) => ({
          url: `dashboard/submits/${submitId}/material`,
        }),
        providesTags: (_result, _error, submitId) => [
          { type: "MaterialLists", id: submitId },
        ],
      }),
      addMaterial: build.mutation<
        Answer,
        { submitId: string } & (
          | { lines: MaterialInput[]; origin?: "pasted" }
          | { fromOffer: true }
        )
      >({
        extraOptions,
        query: ({ submitId, ...body }) => ({
          url: `dashboard/submits/${submitId}/material`,
          method: "POST",
          body,
        }),
        onQueryStarted: ({ submitId }, { dispatch, queryFulfilled }) => {
          keep(submitId, dispatch, queryFulfilled);
        },
      }),
      changeMaterial: build.mutation<
        Answer,
        {
          submitId: string;
          lineId: string;
          change: Partial<
            MaterialInput & {
              state: MaterialStatus["state"];
              installed: number | string | null;
            }
          >;
        }
      >({
        extraOptions,
        query: ({ submitId, lineId, change }) => ({
          url: `dashboard/submits/${submitId}/material/${lineId}`,
          method: "PATCH",
          body: change,
        }),
        // A new state shows at once and goes back if it could not be saved.
        onQueryStarted: async (
          { submitId, lineId, change },
          { dispatch, queryFulfilled }
        ) => {
          const patch = dispatch(
            materialListApi.util.updateQueryData(
              "getMaterialList",
              submitId,
              (draft) => {
                const line = draft.data.lines.find(
                  (entry) => entry._id === lineId
                );
                if (line && change.state) line.state = change.state;
              }
            )
          );
          if (!(await keep(submitId, dispatch, queryFulfilled))) patch.undo();
        },
      }),
      deleteMaterial: build.mutation<
        Answer,
        { submitId: string; lineId: string }
      >({
        extraOptions,
        query: ({ submitId, lineId }) => ({
          url: `dashboard/submits/${submitId}/material/${lineId}`,
          method: "DELETE",
        }),
        onQueryStarted: ({ submitId }, { dispatch, queryFulfilled }) => {
          keep(submitId, dispatch, queryFulfilled);
        },
      }),
    };
  },
});

export const {
  useGetMaterialListQuery,
  useAddMaterialMutation,
  useChangeMaterialMutation,
  useDeleteMaterialMutation,
} = materialListApi;
