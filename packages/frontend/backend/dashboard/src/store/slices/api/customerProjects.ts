import type { CustomerView } from "../../../portal/customerView";
import { api } from "./api";

type Answer<T> = { success: boolean; data: T };

/** A project at another company in which this one is the customer. */
export interface CustomerProject {
  id: string;
  submitId: string;
  company: string;
  title: string;
  /** Title of the current step; empty before the first. */
  state: string;
  projectNumber: string;
  costCentre: string;
  /** Whose address the project has. */
  customer: { id: string; name: string };
  people: string[];
  /** Somebody agreed, a second person has to. */
  waiting: boolean;
}
export interface CustomerProjects {
  projects: CustomerProject[];
  /** Of this person, not in the company so far. */
  open: { submitId: string; company: string; title: string }[];
  people: { id: string; name: string }[];
  mayManage: boolean;
  /** Names of who takes part on their own already. */
  refused?: string[];
}

const PROJECTS = { type: "Assignments", id: "CUSTOMER" } as const;
const once = { maxRetries: 0 };

/** The start page of customers, and companies that are the customer. */
export const customerProjectsApi = api.injectEndpoints({
  endpoints: (build) => ({
    getCustomerView: build.query<Answer<CustomerView>, string>({
      query: (submitId) => ({
        url: `dashboard/submits/${submitId}/customer-view`,
      }),
      providesTags: [
        "Submits",
        "Steps",
        "Offers",
        "ExtraServices",
        "UnreadMessages",
        "Bookings",
        "Vaults",
        "Chats",
      ],
    }),
    getCustomerProjects: build.query<Answer<CustomerProjects>, void>({
      query: () => ({ url: "dashboard/customer-projects" }),
      providesTags: [PROJECTS],
    }),
    addCustomerProject: build.mutation<Answer<CustomerProjects>, string>({
      extraOptions: once,
      query: (submitId) => ({
        url: "dashboard/customer-projects",
        method: "POST",
        body: { submitId },
      }),
      invalidatesTags: [PROJECTS],
    }),
    saveCustomerProject: build.mutation<
      Answer<CustomerProjects>,
      {
        id: string;
        change: {
          projectNumber: string;
          costCentre: string;
          userIds: string[];
        };
      }
    >({
      extraOptions: once,
      query: ({ id, change }) => ({
        url: `dashboard/customer-projects/${id}`,
        method: "PUT",
        body: change,
      }),
      invalidatesTags: [PROJECTS, "Submits"],
    }),
    leaveCustomerProject: build.mutation<Answer<CustomerProjects>, string>({
      extraOptions: once,
      query: (id) => ({
        url: `dashboard/customer-projects/${id}`,
        method: "DELETE",
      }),
      invalidatesTags: [PROJECTS, "Submits"],
    }),
  }),
});

export const {
  useGetCustomerViewQuery,
  useGetCustomerProjectsQuery,
  useAddCustomerProjectMutation,
  useSaveCustomerProjectMutation,
  useLeaveCustomerProjectMutation,
} = customerProjectsApi;
