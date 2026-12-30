"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useRef } from "react";
import { buttonClasses } from "../shared/page/classes";

/**
 * A question in the page before something that cannot be undone or leaves
 * the house. Takes the focus; Escape means no.
 */
export const ConfirmRow = ({
  question,
  yes,
  onYes,
  onNo,
  isBusy = false,
  isDanger = false,
  children,
}: {
  question: React.ReactNode;
  yes: string;
  onYes: () => void;
  onNo: () => void;
  isBusy?: boolean;
  isDanger?: boolean;
  /** Between the question and the buttons. */
  children?: React.ReactNode;
}) => {
  const confirm = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    confirm.current?.focus();
  }, []);
  return (
    <div
      role="group"
      className="rounded-lg bg-gray-50 p-3 sm:p-4"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !isBusy) onNo();
      }}
    >
      <div className="text-gray-900">{question}</div>
      {children}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button
          ref={confirm}
          type="button"
          disabled={isBusy}
          onClick={onYes}
          className={buttonClasses(isDanger ? "danger" : "primary")}
        >
          {isBusy && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          {yes}
        </button>
        <button
          type="button"
          disabled={isBusy}
          onClick={onNo}
          className={buttonClasses("secondary")}
        >
          Abbrechen
        </button>
      </div>
    </div>
  );
};

export default ConfirmRow;
