"use client";
import { useEffect, useState } from "react";
import { IsUpdateChatLoadingState } from "./ChatSubmitSettings";
import {
  useGetChatQuery,
  useUpdateChatMutation,
} from "@com.synergy/frontend-backend-dashboard/chatApi";
import { Types } from "mongoose";
import SumbitMembersRights from "../../submits/members/SumbitMembersRights";
import { inputClasses } from "../../shared/page/classes";

/* eslint-disable-next-line */
export interface ChatSettingsProps {
  params: { id: string; chatId: string };
  saveChatToggle: boolean;
  setSaveChatToggle: (saveChatToggle: boolean) => void;
  editChatToggle: boolean;
  setEditChatToggle: (editChatToggle: boolean) => void;
  isUpdateChatLoading: IsUpdateChatLoadingState;
  setIsUpdateChatLoading: React.Dispatch<
    React.SetStateAction<IsUpdateChatLoadingState>
  >;
}

export const ChatSettings = (props: ChatSettingsProps) => {
  const {
    params,
    params: { id: submitId, chatId },
    saveChatToggle,
    setSaveChatToggle,
    editChatToggle,
    setEditChatToggle,
    isUpdateChatLoading,
    setIsUpdateChatLoading,
  } = props;

  const [
    updateChat,
    { isLoading: isUpdateChatMutationLoading, error: updateChatMutationError },
  ] = useUpdateChatMutation();

  const {
    data: chat,
    isLoading: isGetChatLoading,
    error,
  } = useGetChatQuery(
    { submitId: submitId, chatId },
    {
      refetchOnFocus: true,
      refetchOnReconnect: true,
      refetchOnMountOrArgChange: true,
    }
  );

  const [editChat, setEditChat] = useState<Partial<any>>({
    _id: new Types.ObjectId(chatId),
    submitId: new Types.ObjectId(submitId),
    title: chat?.data.chat.title,
    description: chat?.data.chat.description,
  });

  useEffect(() => {
    setEditChat({
      ...editChat,
      _id: new Types.ObjectId(chatId),
      submitId: new Types.ObjectId(submitId),
    });
  }, [chatId, submitId]);

  useEffect(() => {
    setEditChat({
      ...editChat,
      title: chat?.data.chat.title,
      description: chat?.data.chat.description,
    });
  }, [chat]);

  useEffect(() => {
    if (saveChatToggle) {
      // Set the loading state at the beginning in order to make sure we are handling the loading state
      // correctly in StepSingle in case other loading states from isUpdateChatLoading are false (due to no change)
      setIsUpdateChatLoading({
        ...isUpdateChatLoading,
        titleDesc: true,
      });
      updateChat(editChat);
    } else {
      // This is done in case we do not have any changes and the StepSubmit useEffect
      // needs the isUpdateChatLoading state to be updated in order to reset the saveChatToggle
      // and editChatToggle states
      setIsUpdateChatLoading({
        ...isUpdateChatLoading,
        titleDesc: false,
      });
    }
  }, [saveChatToggle]);

  useEffect(() => {
    if (isUpdateChatMutationLoading && !isUpdateChatLoading.titleDesc) {
      setIsUpdateChatLoading({
        ...isUpdateChatLoading,
        titleDesc: true,
      });
    } else if (!isUpdateChatMutationLoading && isUpdateChatLoading.titleDesc) {
      setIsUpdateChatLoading({
        ...isUpdateChatLoading,
        titleDesc: false,
      });
    }
  }, [isUpdateChatMutationLoading]);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-gray-50">
      <div className="max-w-3xl px-4 py-5 sm:px-6">
        {isGetChatLoading ? (
          <div role="status" className="animate-pulse space-y-3">
            <span className="sr-only">Wird geladen…</span>
            <div className="h-6 w-48 rounded-lg bg-gray-200" />
            <div className="h-20 rounded-xl bg-gray-200" />
          </div>
        ) : editChatToggle ? (
          <div className="space-y-4">
            <label className="block text-sm font-medium text-gray-900">
              Name der Unterhaltung
              <input
                type="text"
                className={`${inputClasses} mt-1 font-normal`}
                value={editChat?.title ?? ""}
                onChange={(e) =>
                  setEditChat({
                    ...editChat,
                    title: e.target.value,
                  })
                }
              />
            </label>
            <label className="block text-sm font-medium text-gray-900">
              Beschreibung (freiwillig)
              <textarea
                rows={3}
                className={`${inputClasses} mt-1 font-normal`}
                value={editChat?.description ?? ""}
                onChange={(e) =>
                  setEditChat({
                    ...editChat,
                    description: e.target.value,
                  })
                }
              />
            </label>
          </div>
        ) : (
          chat?.data.chat.description && (
            <p className="text-gray-700">{chat.data.chat.description}</p>
          )
        )}
        <SumbitMembersRights
          params={params}
          submit={chat?.data.chat}
          updateSubmit={updateChat}
          isGetSubmitLoading={isGetChatLoading}
          isUpdateSubmitMutationLoading={isUpdateChatMutationLoading}
          saveSubmitToggle={saveChatToggle}
          setSaveSubmitToggle={setSaveChatToggle}
          editSubmitToggle={editChatToggle}
          setEditSubmitToggle={setEditChatToggle}
          isUpdateSubmitLoading={isUpdateChatLoading}
          setIsUpdateSubmitLoading={setIsUpdateChatLoading}
          showActions
          styles={{ containerClassName: "w-full mt-6" }}
        />
      </div>
    </div>
  );
};

export default ChatSettings;
