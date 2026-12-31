"use client";

import { type ReactNode, useEffect, useRef } from "react";
import { Maximize2, MessageCircleQuestion, RotateCcw, X } from "lucide-react";
import type { OrderRole } from "@com.synergy/frontend-backend-dashboard/access";
import type { AssistantPlace } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/page";
import { startQuestions } from "@com.synergy/frontend-backend-dashboard/assistant/dashboard/startQuestions";
import { AssistantInput } from "../../assistant/AssistantInput";
import { AssistantMessages } from "../../assistant/AssistantMessages";
import type { AssistantQuestion } from "../../assistant/session";
import { buttonClasses, focusRing } from "../shared/page/classes";
import type { AssistantLayout } from "./assistantLayout";
import type { Talk } from "./useTalk";

const WELCOME: Record<OrderRole, string> = {
  office:
    "Fragen Sie nach allem, was im Dashboard steht, oder sagen Sie, was zu tun ist. Geändert wird erst, was Sie bestätigen.",
  crew: "Fragen Sie nach Terminen und Aufträgen, oder lassen Sie Stunden eintragen. Geändert wird erst, was Sie bestätigen.",
  customer:
    "Fragen Sie nach dem Stand Ihrer Anfrage. Der Assistent liest nur, was Sie hier auch selbst sehen.",
  guest:
    "Fragen Sie nach Ihren Aufgaben und Nachrichten. Geändert wird erst, was Sie bestätigen.",
};

const HeaderButton = ({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={label}
    title={label}
    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 ${focusRing}`}
  >
    {children}
  </button>
);

interface ConversationProps {
  place: AssistantPlace;
  role: OrderRole;
  layout: AssistantLayout;
  talk: Talk;
  /** A question was asked. */
  onAsk: () => void;
  onOpen: () => void;
  onClose: () => void;
}

/** The conversation with its heading and the field below. */
export const Conversation = ({
  place,
  role,
  layout,
  talk,
  onAsk,
  onOpen,
  onClose,
}: ConversationProps) => {
  const ask = (question: AssistantQuestion): boolean => {
    const isSent = talk.ask(question);
    if (isSent) onAsk();
    return isSent;
  };
  const { messages, phase, failure } = talk;
  const isCard = layout === "card";
  const isWindow = layout === "window";
  const startAnew = () => void talk.reset();

  // Shown again or larger, the list would start at its top; and whoever has
  // opened the window wants to write. Not on a phone: its keyboard would
  // cover the conversation.
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const thread = content.current?.querySelector('[role="log"]');
    if (thread) thread.scrollTop = thread.scrollHeight;
    if (isWindow && !window.matchMedia("(pointer: coarse)").matches) {
      content.current
        ?.querySelector<HTMLElement>("form textarea")
        ?.focus({ preventScroll: true });
    }
  }, [isWindow, layout]);

  return (
    <div
      ref={content}
      onKeyDown={(event) => {
        if (event.key === "Escape" && isWindow) onClose();
      }}
      className="flex h-full min-h-0 flex-col"
    >
      <div className="flex min-h-[3.25rem] shrink-0 items-center gap-1 border-b border-gray-200 pl-4 pr-1">
        <h2 className="flex min-w-0 flex-1 items-center gap-2 text-base font-semibold text-gray-900">
          <MessageCircleQuestion
            className="h-5 w-5 shrink-0 text-gray-500"
            aria-hidden="true"
          />
          Assistent
        </h2>
        {messages.length > 0 && (
          <HeaderButton label="Neues Gespräch" onClick={startAnew}>
            <RotateCcw className="h-5 w-5" aria-hidden="true" />
          </HeaderButton>
        )}
        {isCard && (
          <HeaderButton label="Größer öffnen" onClick={onOpen}>
            <Maximize2 className="h-5 w-5" aria-hidden="true" />
          </HeaderButton>
        )}
        {isWindow && (
          <HeaderButton label="Schließen" onClick={onClose}>
            <X className="h-5 w-5" aria-hidden="true" />
          </HeaderButton>
        )}
      </div>

      <AssistantMessages
        assistant={{ ...talk, ask }}
        className={isCard ? "max-h-[24rem]" : "min-h-0 flex-1"}
        welcome={<p className="text-sm text-gray-600">{WELCOME[role]}</p>}
        startQuestions={startQuestions(role, place)}
        failureAction={
          failure && !failure.canRetry ? (
            <button
              type="button"
              onClick={startAnew}
              className={buttonClasses("secondary")}
            >
              Neues Gespräch
            </button>
          ) : undefined
        }
      />

      <div className="shrink-0 border-t border-gray-200 px-3 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <AssistantInput
          draft={talk.draft}
          onDraft={talk.setDraft}
          onAsk={(text) => ask({ text })}
          onStop={talk.stop}
          isRunning={phase === "running"}
        />
      </div>
    </div>
  );
};

export default Conversation;
