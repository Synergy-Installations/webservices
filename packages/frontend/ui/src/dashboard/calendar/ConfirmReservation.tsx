"use client";

import { useState } from "react";
import { useConfirmReservationMutation } from "@com.synergy/frontend-backend-dashboard/bookingApi";
import { buttonClasses } from "../shared/page/classes";
import { bookingProblem } from "./bookingTexts";
import { MAILS_FAILED } from "./InformCustomer";
import { useT } from "../shared/language/useT";

/** „Termin fix machen“: the customer has ordered. */
export const ConfirmReservation = ({ bookingId }: { bookingId: string }) => {
  const t = useT();
  const [confirm, { isLoading }] = useConfirmReservationMutation();
  const [message, setMessage] = useState<string | null>(null);

  return (
    <div>
      <button
        type="button"
        disabled={isLoading}
        onClick={async () => {
          setMessage(null);
          const result = await confirm(bookingId);
          if ("error" in result) {
            setMessage(
              bookingProblem(
                result.error,
                "Das hat nicht geklappt. Bitte versuchen Sie es noch einmal."
              )
            );
          } else if (result.data?.data?.mailsFailed) setMessage(MAILS_FAILED);
        }}
        className={buttonClasses("primary", "w-full sm:w-auto")}
      >
        {t(isLoading ? "Einen Moment…" : "Termin fix machen")}
      </button>
      {message && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {t(message)}
        </p>
      )}
    </div>
  );
};

export default ConfirmReservation;
