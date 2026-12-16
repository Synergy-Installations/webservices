"use client";
import { SubmitSingle } from "@com.synergy/frontend-ui/SubmitSingle";
import { SingleSubmitTabs } from "@com.synergy/frontend-ui/SingleSubmitTabs";
import ChatsList from "@com.synergy/frontend-ui/ChatsList";

/* eslint-disable-next-line */
export interface ChatsListSidecarProps {
  children?: React.ReactNode;
  params: { id: string; chatId?: string };
}

/**
 * The messages of an Anfrage, like a messenger: on a large screen the
 * conversations are at the left and the open one beside them; on a phone
 * first the list, then the conversation alone.
 */
export const ChatsListSidecar = ({
  children,
  params,
}: ChatsListSidecarProps) => {
  const { id, chatId } = params;

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <SubmitSingle params={{ id }} />
      <SingleSubmitTabs params={{ id }} />
      <div className="flex min-h-0 flex-1">
        <div
          className={`min-h-0 w-full flex-col md:w-72 md:shrink-0 md:border-r md:border-gray-200 lg:w-80 ${
            chatId ? "hidden md:flex" : "flex"
          }`}
        >
          <ChatsList params={{ id }} activeId={chatId} />
        </div>
        <div
          className={`min-h-0 min-w-0 flex-1 flex-col ${
            chatId ? "flex" : "hidden md:flex"
          }`}
        >
          {children}
        </div>
      </div>
    </div>
  );
};

export default ChatsListSidecar;
