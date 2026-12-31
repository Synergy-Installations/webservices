"use client";

import { Loader2 } from "lucide-react";
import { useId } from "react";
import { buttonClasses } from "../shared/page/classes";
import { onEscape, useQuestionFocus } from "../shared/page/useQuestionFocus";
import { useT } from "../shared/language/useT";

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
  const t = useT();
  const element = useQuestionFocus<HTMLDivElement>();
  const id = useId();
  return (
    <div
      ref={element}
      role="group"
      tabIndex={-1}
      aria-labelledby={id}
      className="rounded-lg bg-gray-50 p-3 focus:outline-none sm:p-4"
      onKeyDown={onEscape(() => isBusy || onNo())}
    >
      <div id={id} className="text-gray-900">
        {question}
      </div>
      {children}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button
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
          {t("Abbrechen")}
        </button>
      </div>
    </div>
  );
};

export default ConfirmRow;
