import type {
  TaskFilters,
  TaskInput,
  TaskRow,
  TaskState,
} from "../../../daily/tasks";
import { api } from "./api";

type Answer<T> = { success: boolean; data: T };

// A refused change is an answer, and a retry could do it twice.
const extraOptions = { maxRetries: 0 };

export const tasksApi = api.injectEndpoints({
  endpoints: (build) => ({
    getTasks: build.query<
      Answer<{ rows: TaskRow[]; hasMore: boolean }>,
      TaskFilters & { submitId?: string }
    >({
      extraOptions: { maxRetries: 1 },
      query: ({ done, ...params }) => ({
        url: "dashboard/tasks",
        params: { ...params, ...(done ? { done: "1" } : {}) },
      }),
      // Ticking a task of a step refreshes only „MINE“.
      providesTags: ["Tasks", { type: "Tasks", id: "MINE" }],
    }),
    getTaskPeople: build.query<
      Answer<{ people: { _id: string; name: string }[] }>,
      string | null
    >({
      extraOptions: { maxRetries: 1 },
      query: (submitId) => ({
        url: "dashboard/tasks/people",
        params: submitId ? { submitId } : {},
      }),
      keepUnusedDataFor: 30,
    }),
    createFreeTask: build.mutation<Answer<{ _id: string }>, TaskInput>({
      extraOptions,
      query: (body) => ({ url: "dashboard/tasks", method: "POST", body }),
      invalidatesTags: ["Tasks"],
    }),
    saveFreeTask: build.mutation<
      Answer<undefined>,
      TaskInput & { id: string; revision: number }
    >({
      extraOptions,
      query: ({ id, ...body }) => ({
        url: `dashboard/tasks/${id}`,
        method: "PATCH",
        body,
      }),
      invalidatesTags: ["Tasks"],
    }),
    setFreeTaskState: build.mutation<
      Answer<undefined>,
      { id: string; state: TaskState }
    >({
      extraOptions,
      query: ({ id, state }) => ({
        url: `dashboard/tasks/${id}`,
        method: "PATCH",
        body: { state },
      }),
      invalidatesTags: ["Tasks"],
    }),
    deleteFreeTask: build.mutation<Answer<undefined>, string>({
      extraOptions,
      query: (id) => ({ url: `dashboard/tasks/${id}`, method: "DELETE" }),
      invalidatesTags: ["Tasks"],
    }),
  }),
});

export const {
  useGetTasksQuery,
  useGetTaskPeopleQuery,
  useCreateFreeTaskMutation,
  useSaveFreeTaskMutation,
  useSetFreeTaskStateMutation,
  useDeleteFreeTaskMutation,
} = tasksApi;
