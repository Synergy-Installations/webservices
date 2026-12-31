"use client";

import { useState } from "react";
import { useCancelBookingMutation } from "@com.synergy/frontend-backend-dashboard/bookingApi";
import { buttonClasses } from "../shared/page/classes";
import { onEscape, useQuestionFocus } from "../shared/page/useQuestionFocus";
import { bookingProblem } from "./bookingTexts";
import { InformCustomer, MAILS_FAILED } from "./InformCustomer";
import { useT } from "../shared/language/useT";

/** „Termin absagen“ with the question right there. */
export const CancelBooking = ({
  bookingId,
  isReservation = false,
  mayInform = true,
  onDone,
}: {
  bookingId: string;
  isReservation?: boolean;
  /** A Montageteam does not decide who gets a mail. */
  mayInform?: boolean;
  onDone: () => void;
}) => {
  const t = useT();
  const [cancel, { isLoading }] = useCancelBookingMutation();
  const [isAsking, setIsAsking] = useState(false);
  const [informCustomer, setInformCustomer] = useState(true);
  const [problem, setProblem] = useState<string | null>(null);
  const [isDone, setIsDone] = useState(false);
  const label = t(isReservation ? "Reservierung aufheben" : "Termin absagen");

  if (isDone) {
    return (
      <div role="status" className="rounded-lg bg-amber-50 p-3 text-sm">
        <p className="text-amber-900">{t(MAILS_FAILED)}</p>
        <button
          type="button"
          onClick={onDone}
          className={buttonClasses("secondary", "mt-2")}
        >
          {t("Verstanden")}
        </button>
      </div>
    );
  }
  if (!isAsking) {
    return (
      <button
        type="button"
        onClick={() => setIsAsking(true)}
        className={buttonClasses("danger", "w-full sm:w-auto")}
      >
        {label}
      </button>
    );
  }

  const submit = async () => {
    setProblem(null);
    const result = await cancel({ id: bookingId, informCustomer });
    if ("error" in result) {
      setProblem(
        bookingProblem(
          result.error,
          "Das hat nicht geklappt, der Termin steht noch. Bitte versuchen Sie es noch einmal."
        )
      );
    } else if (result.data?.data?.mailsFailed) setIsDone(true);
    else onDone();
  };

  return (
    <Asked label={label} onNo={() => isLoading || setIsAsking(false)}>
      <p className="font-medium text-gray-900">
        {t(isReservation ? "Reservierung aufheben?" : "Termin absagen?")}
      </p>
      <p className="mt-1 text-gray-600">{t("Die Tage werden wieder frei.")}</p>
      {mayInform && (
        <InformCustomer checked={informCustomer} onChange={setInformCustomer} />
      )}
      {problem && (
        <p role="alert" className="mt-2 text-red-700">
          {t(problem)}
        </p>
      )}
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <button
          type="button"
          disabled={isLoading}
          onClick={() => setIsAsking(false)}
          className={buttonClasses("secondary")}
        >
          {t("Zurück")}
        </button>
        <button
          type="button"
          disabled={isLoading}
          onClick={submit}
          className={buttonClasses("danger")}
        >
          {t(
            isLoading
              ? "Einen Moment…"
              : `Ja, ${isReservation ? "aufheben" : "absagen"}`
          )}
        </button>
      </div>
    </Asked>
  );
};

const Asked = ({
  label,
  onNo,
  children,
}: {
  label: string;
  onNo: () => void;
  children: React.ReactNode;
}) => {
  const element = useQuestionFocus<HTMLDivElement>();
  return (
    <div
      ref={element}
      role="group"
      tabIndex={-1}
      aria-label={label}
      onKeyDown={onEscape(onNo)}
      className="rounded-xl border border-red-300 bg-white p-3 text-sm focus:outline-none"
    >
      {children}
    </div>
  );
};

export default CancelBooking;
