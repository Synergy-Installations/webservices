"use client";

import { ArrowRight, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { buttonClasses } from "../shared/page/classes";
import type { SetCurrentStep } from "./useStepsPage";

/**
 * „Erledigt, weiter zu: …“ on the current step. Asks once, right there. Give
 * it the id of the current step as `key`, so the question closes when the
 * step changes. Changing the current step sends no e-mail.
 */
export const AdvanceStep = ({
  title,
  next,
  change,
}: {
  title: string;
  next: { _id: unknown; title?: string };
  change: SetCurrentStep;
}) => {
  const [isAsking, setIsAsking] = useState(false);
  const startRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const wasAsking = useRef(false);

  // The buttons replace each other: keep the focus on them.
  useEffect(() => {
    if (isAsking) confirmRef.current?.focus();
    else if (wasAsking.current) startRef.current?.focus();
    wasAsking.current = isAsking;
  }, [isAsking]);

  if (!isAsking) {
    return (
      <button
        ref={startRef}
        type="button"
        onClick={() => setIsAsking(true)}
        className={buttonClasses(
          "primary",
          "relative z-10 mt-4 text-left max-sm:w-full"
        )}
      >
        <span className="min-w-0 break-words">
          Erledigt, weiter zu: {next.title}
        </span>
        <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
      </button>
    );
  }

  return (
    <div
      role="group"
      aria-label="Schritt abschließen"
      className="relative z-10 mt-4 rounded-lg bg-gray-50 p-3 sm:p-4"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !change.isSaving) setIsAsking(false);
      }}
    >
      <p className="text-gray-900">
        Ist <strong>„{title}“</strong> erledigt? Dann läuft als Nächstes{" "}
        <strong>„{next.title}“</strong>.
      </p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button
          ref={confirmRef}
          type="button"
          disabled={change.isSaving}
          onClick={() => change.setCurrent(String(next._id))}
          className={buttonClasses("primary")}
        >
          {change.isSaving && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          Ja, weiter
        </button>
        <button
          type="button"
          disabled={change.isSaving}
          onClick={() => setIsAsking(false)}
          className={buttonClasses("secondary")}
        >
          Abbrechen
        </button>
      </div>
      {change.failed && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          Das hat nicht geklappt. Bitte noch einmal versuchen.
        </p>
      )}
    </div>
  );
};

export default AdvanceStep;
