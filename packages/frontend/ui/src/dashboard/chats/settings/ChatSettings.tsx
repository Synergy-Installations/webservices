"use client";
import {
  useGetChatQuery,
  useUpdateChatMutation,
} from "@com.synergy/frontend-backend-dashboard/chatApi";
import { ContentSettings } from "../../submits/members/ContentSettings";
import type { useStepEditing } from "../../steps/useStepEditing";
import { useT } from "../../shared/language/useT";

/* eslint-disable-next-line */
export interface ChatSettingsProps {
  params: { id: string; chatId: string };
  editing: ReturnType<typeof useStepEditing>;
}

export const ChatSettings = ({ params, editing }: ChatSettingsProps) => {
  const t = useT();
  const [updateChat] = useUpdateChatMutation();
  const { data: chat, isLoading } = useGetChatQuery(
    { submitId: params.id, chatId: params.chatId },
    {
      refetchOnFocus: true,
      refetchOnReconnect: true,
      refetchOnMountOrArgChange: true,
    }
  );

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-gray-50">
      <div className="px-4 py-5 sm:px-6">
        <ContentSettings
          params={params}
          nameLabel={t("Name der Unterhaltung")}
          content={chat?.data.chat}
          isLoading={isLoading}
          update={updateChat}
          editing={editing}
        />
      </div>
    </div>
  );
};

export default ChatSettings;
