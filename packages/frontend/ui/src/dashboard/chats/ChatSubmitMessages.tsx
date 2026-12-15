"use client";
import MessageSubmit from "../messages/MessageSubmit";
import { SingleChatTabs } from "@com.synergy/frontend-ui/SingleChatTabs";
import ChatsListSidecar from "./layout/ChatsListSidecar";

/* eslint-disable-next-line */
export interface ChatSubmitMessagesProps {
  params: { id: string; chatId: string };
  STORAGE_ZONE_REGION: string | undefined;
  STORAGE_ZONE_BASE_HOSTNAME: string | undefined;
  STORAGE_ZONE_NAME: string | undefined;
  STORAGE_ZONE_ACCESS_KEY: string | undefined;
}

export const ChatSubmitMessages = (props: ChatSubmitMessagesProps) => {
  const {
    params,
    STORAGE_ZONE_ACCESS_KEY,
    STORAGE_ZONE_REGION,
    STORAGE_ZONE_BASE_HOSTNAME,
    STORAGE_ZONE_NAME,
  } = props;

  return (
    <ChatsListSidecar params={params}>
      <SingleChatTabs params={params} />
      {/* The key: a half-written message stays in its conversation. */}
      <MessageSubmit
        key={params.chatId}
        params={params}
        STORAGE_ZONE_ACCESS_KEY={STORAGE_ZONE_ACCESS_KEY}
        STORAGE_ZONE_REGION={STORAGE_ZONE_REGION}
        STORAGE_ZONE_BASE_HOSTNAME={STORAGE_ZONE_BASE_HOSTNAME}
        STORAGE_ZONE_NAME={STORAGE_ZONE_NAME}
      />
    </ChatsListSidecar>
  );
};

export default ChatSubmitMessages;
