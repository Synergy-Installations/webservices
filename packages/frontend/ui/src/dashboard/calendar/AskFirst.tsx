"use client";

import { useState } from "react";
import { buttonClasses } from "../shared/page/classes";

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
    <span
      role="group"
      aria-label={question}
      className="flex flex-wrap items-center gap-2 text-sm text-gray-900"
    >
      {question}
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
        Abbrechen
      </button>
    </span>
  );
};

export default AskFirst;
