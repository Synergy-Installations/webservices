"use client";

import ChatsListSidecar from "../layout/ChatsListSidecar";
import SingleChatTabs from "../tabs/SingleChatTabs";
import { useStepEditing } from "../../steps/useStepEditing";
import ChatSettings from "./ChatSettings";

/* eslint-disable-next-line */
export interface ChatSubmitSettingsProps {
  params: { id: string; chatId: string };
}

export const ChatSubmitSettings = ({ params }: ChatSubmitSettingsProps) => {
  const editing = useStepEditing();
  return (
    <ChatsListSidecar params={params}>
      <SingleChatTabs params={params} edit={editing.bar} />
      <ChatSettings params={params} editing={editing} />
    </ChatsListSidecar>
  );
};

export default ChatSubmitSettings;
