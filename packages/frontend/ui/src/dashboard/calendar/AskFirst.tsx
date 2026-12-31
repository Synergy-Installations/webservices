"use client";

import { useState } from "react";
import { buttonClasses } from "../shared/page/classes";
import { onEscape, useQuestionFocus } from "../shared/page/useQuestionFocus";
import { useT } from "../shared/language/useT";

/** A button that asks right where it is before it does something. */
export const AskFirst = ({
  children,
  className,
  question,
  yes,
  onYes,
  disabled = false,
}: {
  children: React.ReactNode;
  className?: string;
  question: string;
  /** „Ja, entfernen“ */
  yes: string;
  onYes: () => unknown;
  disabled?: boolean;
}) => {
  const t = useT();
  const [isAsking, setIsAsking] = useState(false);
  if (!isAsking) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => setIsAsking(true)}
        className={className}
      >
        {children}
      </button>
    );
  }
  return (
    <Asked question={question} onNo={() => setIsAsking(false)}>
      <button
        type="button"
        disabled={disabled}
        onClick={async () => {
          await onYes();
          setIsAsking(false);
        }}
        className={buttonClasses("danger")}
      >
        {yes}
      </button>
      <button
        type="button"
        onClick={() => setIsAsking(false)}
        className={buttonClasses("quiet")}
      >
        {t("Abbrechen")}
      </button>
    </Asked>
  );
};

const Asked = ({
  question,
  onNo,
  children,
}: {
  question: string;
  onNo: () => void;
  children: React.ReactNode;
}) => {
  const element = useQuestionFocus<HTMLSpanElement>();
  return (
    <span
      ref={element}
      role="group"
      tabIndex={-1}
      aria-label={question}
      onKeyDown={onEscape(onNo)}
      className="flex flex-wrap items-center gap-2 text-sm text-gray-900 focus:outline-none"
    >
      {question}
      {children}
    </span>
  );
};

export default AskFirst;
