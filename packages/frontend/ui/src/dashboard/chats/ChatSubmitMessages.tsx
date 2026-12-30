"use client";
import MessageSubmit from "../messages/MessageSubmit";
import { SingleChatTabs } from "@com.synergy/frontend-ui/SingleChatTabs";
import ChatsListSidecar from "./layout/ChatsListSidecar";

/* eslint-disable-next-line */
export interface ChatSubmitMessagesProps {
  params: { id: string; chatId: string };
}

export const ChatSubmitMessages = (props: ChatSubmitMessagesProps) => {
  const { params } = props;

  return (
    <ChatsListSidecar params={params}>
      <SingleChatTabs params={params} />
      {/* The key: a half-written message stays in its conversation. */}
      <MessageSubmit key={params.chatId} params={params} />
    </ChatsListSidecar>
  );
};

export default ChatSubmitMessages;
