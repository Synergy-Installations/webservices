"use client";

import { useEffect, useState } from "react";
import { debounce } from "../../../shared/utils/debounce/Debounce";
import ChatsListSidecar from "../layout/ChatsListSidecar";
import SingleChatTabs from "../tabs/SingleChatTabs";
import ChatSettings from "./ChatSettings";

export interface IsUpdateChatLoadingState {
  titleDesc?: boolean;
  membersRights?: boolean;
}

/* eslint-disable-next-line */
export interface ChatSubmitSettingsProps {
  params: { id: string; chatId: string };
}

export const ChatSubmitSettings = (props: ChatSubmitSettingsProps) => {
  const { params } = props;

  const [saveChatToggle, setSaveChatToggle] = useState<boolean>(false);
  const [editChatToggle, setEditChatToggle] = useState<boolean>(false);
  const [isUpdateChatLoading, setIsUpdateChatLoading] =
    useState<IsUpdateChatLoadingState>({
      titleDesc: false,
      membersRights: false,
    });

  const debouncedResetSaveEditChatToggle = debounce(() => {
    if (
      saveChatToggle &&
      !isUpdateChatLoading.titleDesc &&
      !isUpdateChatLoading.membersRights
    ) {
      setSaveChatToggle(false);
      setEditChatToggle(false);
    } else {
      debouncedResetSaveEditChatToggle();
    }
  }, 50);

  useEffect(() => {
    debouncedResetSaveEditChatToggle();
  }, [isUpdateChatLoading]);

  return (
    <>
      <ChatsListSidecar params={params}>
          <SingleChatTabs
            params={params}
            SingleChatTabsEdit={{
              saveChatToggle: saveChatToggle,
              setSaveChatToggle: setSaveChatToggle,
              editChatToggle: editChatToggle,
              setEditChatToggle: setEditChatToggle,
              isUpdateChatLoading: isUpdateChatLoading,
              setIsUpdateChatLoading: setIsUpdateChatLoading,
            }}
          />
          <ChatSettings
            params={params}
            saveChatToggle={saveChatToggle}
            setSaveChatToggle={setSaveChatToggle}
            editChatToggle={editChatToggle}
            setEditChatToggle={setEditChatToggle}
            isUpdateChatLoading={isUpdateChatLoading}
            setIsUpdateChatLoading={setIsUpdateChatLoading}
          />
      </ChatsListSidecar>
    </>
  );
};

export default ChatSubmitSettings;
