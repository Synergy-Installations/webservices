"use client";

import { useEffect, useRef } from "react";

/**
 * For a question that appears in the page: it takes the focus, so that it is
 * read out and the keyboard goes on from there. When it is gone, the focus
 * goes back to where it was, or to the button that is in its place again.
 */
export function useQuestionFocus<T extends HTMLElement>() {
  const question = useRef<T>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const place = question.current?.parentElement;
    const index = Array.from(place?.children ?? []).indexOf(question.current!);
    question.current?.focus();
    return () => {
      // Somebody else has it already.
      if (document.activeElement && document.activeElement !== document.body) {
        return;
      }
      if (before?.isConnected && before !== document.body) {
        before.focus({ preventScroll: true });
        return;
      }
      const buttons = "button:enabled, a[href]";
      const instead = place?.children[index];
      const next = instead?.matches(buttons)
        ? (instead as HTMLElement)
        : (instead?.querySelector<HTMLElement>(buttons) ??
          place?.querySelector<HTMLElement>(buttons));
      next?.focus({ preventScroll: true });
    };
  }, []);
  return question;
}

/** Escape means no, and does not also close a window around the question. */
export const onEscape =
  (cancel: () => void) =>
  (event: React.KeyboardEvent): void => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    cancel();
  };
