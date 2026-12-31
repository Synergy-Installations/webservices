"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";
import { SendHorizontal, Square } from "lucide-react";
import { MessageTextField } from "../dashboard/messages/MessageTextField";
import { type LookProps, lookOf } from "./look";

interface AssistantInputProps extends LookProps {
  /** False keeps the text in the field: an answer is still being written. */
  onAsk: (text: string) => boolean;
  onStop: () => void;
  isRunning: boolean;
  /** E.g. while files are uploading. */
  isDisabled?: boolean;
  maxLength?: number;
  autoFocus?: boolean;
  /** Kept outside, both together: for a field that moves to another place. */
  draft?: string;
  onDraft?: (text: string) => void;
  /** Before the field: a button for files. */
  children?: ReactNode;
}

/**
 * The field for a question: Enter sends, Shift+Enter starts a new line. While
 * Claude writes, „Senden“ becomes „Anhalten“; writing goes on meanwhile.
 */
export const AssistantInput = ({
  onAsk,
  onStop,
  isRunning,
  isDisabled = false,
  maxLength = 10_000,
  autoFocus = false,
  draft,
  onDraft,
  children,
  ...look
}: AssistantInputProps) => {
  const { texts, classes } = lookOf(look);
  const [own, setOwn] = useState("");
  const text = draft ?? own;
  const setText = onDraft ?? setOwn;
  const formRef = useRef<HTMLFormElement>(null);

  // Not the attribute: it would make phones scroll while a panel opens.
  useEffect(() => {
    if (autoFocus) {
      formRef.current
        ?.querySelector("textarea")
        ?.focus({ preventScroll: true });
    }
  }, [autoFocus]);

  const send = () => {
    if (isRunning || isDisabled || !text.trim()) return;
    if (onAsk(text)) setText("");
  };

  return (
    <form
      ref={formRef}
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
      className="flex items-end gap-2"
    >
      {children}
      <MessageTextField
        aria-label={texts.question}
        placeholder={texts.placeholder}
        value={text}
        maxLength={maxLength}
        onChange={(event) => setText(event.target.value)}
        onSend={send}
        look={classes.field}
      />
      {isRunning ? (
        <button
          key="stop"
          type="button"
          onClick={onStop}
          aria-label={texts.stop}
          title={texts.stop}
          className={`${classes.secondary} shrink-0`}
        >
          <Square aria-hidden className="h-5 w-5" />
        </button>
      ) : (
        <button
          key="send"
          type="submit"
          disabled={isDisabled || !text.trim()}
          aria-label={texts.send}
          title={texts.send}
          className={`${classes.primary} shrink-0`}
        >
          <SendHorizontal aria-hidden className="h-5 w-5" />
        </button>
      )}
    </form>
  );
};

export default AssistantInput;
