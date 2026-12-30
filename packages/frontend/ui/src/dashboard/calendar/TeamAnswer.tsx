"use client";

import { useId, useState } from "react";
import { useAnswerBookingMutation } from "@com.synergy/frontend-backend-dashboard/bookingApi";
import { buttonClasses, inputClasses } from "../shared/page/classes";
import { bookingProblem } from "./bookingTexts";

/**
 * „Bitte bestätigen“: a Montageteam says yes, or no with a reason. A no only
 * tells the office; the appointment stays until the office changes it.
 */
export const TeamAnswer = ({
  bookingId,
  teamId,
}: {
  bookingId: string;
  /** Only from the office, for a team that called. */
  teamId?: string;
}) => {
  const [answer, { isLoading }] = useAnswerBookingMutation();
  const [isDeclining, setIsDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const reasonId = useId();

  const send = async (accepted: boolean) => {
    if (!accepted && !reason.trim()) {
      setProblem("Bitte kurz schreiben, warum es nicht geht.");
      return;
    }
    setProblem(null);
    const result = await answer({
      id: bookingId,
      ...(teamId ? { teamId } : {}),
      accepted,
      ...(accepted ? {} : { reason: reason.trim() }),
    });
    if ("error" in result) {
      setProblem(
        bookingProblem(
          result.error,
          "Nicht gespeichert. Bitte versuchen Sie es noch einmal."
        )
      );
    } else {
      setIsDeclining(false);
      setReason("");
    }
  };

  return (
    <div className="text-sm">
      {isDeclining ? (
        <>
          <label htmlFor={reasonId} className="mb-1 block text-gray-900">
            Warum geht es nicht?
          </label>
          <textarea
            id={reasonId}
            rows={2}
            maxLength={500}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            className={inputClasses}
          />
          <p className="mt-1 text-gray-600">
            Das Büro bekommt eine Nachricht und plant um. Bis dahin bleibt der
            Termin stehen.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={isLoading}
              onClick={() => send(false)}
              className={buttonClasses("danger")}
            >
              Ablehnen
            </button>
            <button
              type="button"
              disabled={isLoading}
              onClick={() => {
                setIsDeclining(false);
                setProblem(null);
              }}
              className={buttonClasses("quiet")}
            >
              Zurück
            </button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={isLoading}
            onClick={() => send(true)}
            className={buttonClasses(teamId ? "secondary" : "primary")}
          >
            {teamId ? "Team hat zugesagt" : "Termin bestätigen"}
          </button>
          <button
            type="button"
            disabled={isLoading}
            onClick={() => setIsDeclining(true)}
            className={buttonClasses("quiet")}
          >
            {teamId ? "Team hat abgelehnt" : "Geht nicht"}
          </button>
        </div>
      )}
      {problem && (
        <p role="alert" className="mt-2 text-red-700">
          {problem}
        </p>
      )}
    </div>
  );
};

export default TeamAnswer;
