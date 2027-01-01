"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { FileText } from "lucide-react";
import type { AssistantCard } from "@com.synergy/frontend-backend-dashboard/assistant/events";
import type { AssistantProposal } from "@com.synergy/frontend-backend-dashboard/assistant/proposals";
import { AssistantText } from "./AssistantText";
import { type LookProps, lookOf } from "./look";
import { ProposalGroup } from "./ProposalCard";
import type { AssistantControls } from "./useAssistant";
import type { AssistantMessage, AssistantPart } from "./session";

/** Who has scrolled up further than this is reading there. */
const NEAR_END_PX = 80;

type Shown =
  | Exclude<AssistantPart, { type: "proposal" }>
  | { type: "proposals"; proposals: AssistantProposal[] };

/** Cards that follow each other stand together. */
function grouped(parts: readonly AssistantPart[]): Shown[] {
  const shown: Shown[] = [];
  parts.forEach((part) => {
    if (part.type !== "proposal") {
      shown.push(part);
      return;
    }
    const last = shown[shown.length - 1];
    if (last?.type === "proposals") last.proposals.push(part.proposal);
    else shown.push({ type: "proposals", proposals: [part.proposal] });
  });
  return shown;
}

const textOf = (message?: AssistantMessage): string =>
  (message?.parts ?? [])
    .map((part) => (part.type === "text" ? part.text : ""))
    .join(" ")
    .replace(/\*\*|\]\([^)]*\)|\[/g, "");

interface AssistantMessagesProps extends LookProps {
  /** What useAssistant returns. */
  assistant: AssistantControls;
  /** An earlier conversation: starts at its top, its cards do nothing. */
  isReadOnly?: boolean;
  /** Shows cards of tools (`AssistantCard`) by their `kind`. */
  renderCard?: (card: AssistantCard) => ReactNode;
  /** In an empty conversation, above the questions to start with. */
  welcome?: ReactNode;
  startQuestions?: readonly string[];
  /** Below a failure, e.g. „Neues Gespräch“ or a phone number. */
  failureAction?: ReactNode;
  /** Height and place of the scrolling area. */
  className?: string;
}

/**
 * The conversation: questions, answers as they are written, cards, what
 * Claude is doing and what went wrong. Scrolls along until the reader scrolls
 * up. Give it a height from outside (`className`).
 */
export const AssistantMessages = ({
  assistant,
  isReadOnly = false,
  renderCard,
  welcome,
  startQuestions = [],
  failureAction,
  className = "",
  ...look
}: AssistantMessagesProps) => {
  const { texts, classes } = lookOf(look);
  const { messages, phase, status, failure } = assistant;
  const isRunning = phase === "running";
  const last = messages[messages.length - 1];

  const thread = useRef<HTMLDivElement>(null);
  const isAtEnd = useRef(!isReadOnly);
  useEffect(() => {
    const element = thread.current;
    if (element && isAtEnd.current) element.scrollTop = element.scrollHeight;
  }, [messages, status, failure, phase]);

  return (
    <div
      ref={thread}
      role="log"
      // The parts below speak for themselves; reading out every piece of an
      // answer while it is written would be noise.
      aria-live="off"
      aria-label={texts.conversation}
      tabIndex={0}
      onScroll={({
        currentTarget: { scrollHeight, scrollTop, clientHeight },
      }) => {
        if (isReadOnly) return;
        isAtEnd.current = scrollHeight - scrollTop - clientHeight < NEAR_END_PX;
      }}
      className={`relative ${classes.thread} ${className}`}
    >
      {phase === "loading" && <p className={classes.note}>{texts.loading}</p>}
      {phase !== "loading" && messages.length === 0 && (
        <>
          {welcome}
          {startQuestions.length > 0 && (
            <ul
              aria-label={texts.suggestions}
              className="flex flex-col items-start gap-2"
            >
              {startQuestions.map((question) => (
                <li key={question}>
                  <button
                    type="button"
                    onClick={() => assistant.ask({ text: question })}
                    className={classes.suggestion}
                  >
                    {question}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {messages.map((message, place) => {
        const isUser = message.role === "user";
        const isStreaming =
          isRunning && !isUser && place === messages.length - 1;
        const parts = grouped(message.parts);
        return (
          <div
            key={message.id}
            className={`flex flex-col gap-3 ${isUser ? classes.question : classes.answer}`}
          >
            <span className="sr-only">
              {isUser ? texts.you : texts.assistant}:
            </span>
            {parts.map((part, index) => {
              switch (part.type) {
                case "text":
                  return isUser ? (
                    <p key={index} className="whitespace-pre-line break-words">
                      {part.text}
                    </p>
                  ) : (
                    <AssistantText
                      key={index}
                      text={part.text}
                      isStreaming={isStreaming && index === parts.length - 1}
                      linkClass={classes.link}
                    />
                  );
                case "file":
                  return (
                    <p
                      key={index}
                      className="flex items-center gap-2 break-all text-sm"
                    >
                      <FileText aria-hidden className="h-4 w-4 shrink-0" />
                      <span>
                        {part.name}
                        {part.isGone && (
                          <span className={`block ${classes.note}`}>
                            {texts.fileGone}
                          </span>
                        )}
                      </span>
                    </p>
                  );
                case "card":
                  return <div key={index}>{renderCard?.(part.card)}</div>;
                case "proposals":
                  return (
                    <ProposalGroup
                      key={part.proposals[0].id}
                      {...look}
                      proposals={part.proposals}
                      isReadOnly={isReadOnly}
                      onRun={(...card) => void assistant.run(...card)}
                      onRunAll={(cards) => void assistant.runAll(cards)}
                      onReject={(id) => void assistant.reject(id)}
                    />
                  );
              }
            })}
            {message.note && (
              <p className={classes.note}>{texts[message.note]}</p>
            )}
          </div>
        );
      })}

      {isRunning && (status || last?.role === "user") && (
        <p className={classes.note}>
          <span className="motion-safe:animate-pulse">
            {status ?? texts.thinking}
          </span>
        </p>
      )}

      {failure && (
        <div className={classes.failure}>
          <p>{texts.failures[failure.code]}</p>
          <div className="flex flex-wrap gap-2">
            {failure.canRetry && (
              <button
                type="button"
                onClick={() => void assistant.retry()}
                className={classes.secondary}
              >
                {texts.again}
              </button>
            )}
            {failureAction}
          </div>
        </div>
      )}

      <Announcement
        isRunning={isRunning}
        words={
          failure
            ? texts.failures[failure.code]
            : isRunning
              ? (status ?? texts.thinking)
              : last?.role === "assistant"
                ? `${texts.answerDone} ${textOf(last)}`
                : ""
        }
      />
    </div>
  );
};

const nothing = async () => {};

/** An earlier conversation as `assistant`, together with `isReadOnly`. */
export const readOnly = (
  messages: readonly AssistantMessage[]
): AssistantControls => ({
  messages,
  phase: "ready",
  status: null,
  failure: null,
  info: null,
  ask: () => false,
  stop: () => {},
  retry: nothing,
  reset: nothing,
  reload: nothing,
  run: nothing,
  runAll: nothing,
  reject: nothing,
});

/**
 * For screen readers: what is happening, then the whole answer at once. Says
 * nothing about a conversation that was only opened.
 */
const Announcement = ({
  isRunning,
  words,
}: {
  isRunning: boolean;
  words: string;
}) => {
  const [hasRun, setHasRun] = useState(isRunning);
  useEffect(() => {
    if (isRunning) setHasRun(true);
  }, [isRunning]);
  return (
    <p role="status" aria-live="polite" className="sr-only">
      {hasRun ? words : ""}
    </p>
  );
};

export default AssistantMessages;
