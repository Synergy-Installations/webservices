import { api } from "./api";
import type { AssetInterface } from "@com.synergy/frontend-backend-dashboard/step";
import {
  GetMessagesInterface,
  MessageInterface,
} from "@com.synergy/frontend-backend-dashboard/message";
import type { UnreadBySubmit } from "../../../messages/unread";

/** A conversation or a step of an Anfrage. */
export interface MessagePlaceIds {
  submitId: string;
  stepId?: string;
  chatId?: string;
}

const placeUrl = ({ submitId, stepId, chatId }: MessagePlaceIds) =>
  chatId
    ? `dashboard/submits/${submitId}/chats/${chatId}/messages`
    : `dashboard/submits/${submitId}/steps/${stepId}/messages`;

export const messageApi = api.injectEndpoints({
  endpoints: (build) => ({
    getMessages: build.query<GetMessagesInterface, MessagePlaceIds>({
      query: placeUrl,
      providesTags: [{ type: "Messages", id: "LIST" }],
    }),
    /**
     * Repeats a lost answer: the server stores each `clientId` once.
     */
    addMessage: build.mutation<
      { success: boolean; data: MessageInterface },
      MessagePlaceIds & {
        message: string;
        assets: AssetInterface[];
        clientId: string;
      }
    >({
      query: ({ submitId, stepId, chatId, ...body }) => ({
        url: placeUrl({ submitId, stepId, chatId }),
        method: "POST",
        body,
      }),
      invalidatesTags: [{ type: "Messages", id: "LIST" }],
    }),
    deleteMessage: build.mutation<
      { success: boolean },
      { submitId: string; messageId: string }
    >({
      query: ({ submitId, messageId }) => ({
        url: `dashboard/submits/${submitId}/messages/${messageId}`,
        method: "DELETE",
      }),
      invalidatesTags: [{ type: "Messages", id: "LIST" }],
    }),
    /** Unread messages of everything the user may read, in one answer. */
    getUnreadMessages: build.query<
      { success: boolean; data: UnreadBySubmit },
      void
    >({
      query: () => "dashboard/messages/unread",
      providesTags: ["UnreadMessages"],
    }),
    /** The user has seen the messages up to `upTo` (ISO time). */
    markMessagesRead: build.mutation<
      { success: boolean },
      MessagePlaceIds & { upTo: string }
    >({
      query: ({ submitId, ...body }) => ({
        url: `dashboard/submits/${submitId}/messages/read`,
        method: "POST",
        body,
      }),
      invalidatesTags: ["UnreadMessages", "Notifications"],
    }),
  }),
});

export const {
  useAddMessageMutation,
  useDeleteMessageMutation,
  useGetMessagesQuery,
  useGetUnreadMessagesQuery,
  useMarkMessagesReadMutation,
} = messageApi;
