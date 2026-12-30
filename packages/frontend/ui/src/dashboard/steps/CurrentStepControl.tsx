import {
  useGetSubmitQuery,
  useUpdateSubmitMutation,
} from "@com.synergy/frontend-backend-dashboard/submitApi";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";

/* eslint-disable-next-line */
export interface CurrentStepControlProps {
  submitId: string;
  stepId: string;
}

/**
 * "Aktuell" badge of a step, and for who may change the status of the
 * Anfrage (admins, "Anfrage-Status ändern"): make it the current step, or
 * take that mark away. The current step is the status of the Anfrage.
 */
export const CurrentStepControl = ({
  submitId,
  stepId,
}: CurrentStepControlProps) => {
  const { data: submit } = useGetSubmitQuery(submitId);
  const [updateSubmit, { isLoading, isError }] = useUpdateSubmitMutation();
  const { hasRight } = useAccess();
  const canSetCurrent = hasRight("all:status", "all:*");
  const isCurrent =
    !!submit?.data?.currentStepId &&
    String(submit.data.currentStepId) === stepId;

  if (!isCurrent && !canSetCurrent) return null;

  return (
    <div className="flex flex-wrap items-center gap-2 mt-2">
      {isCurrent && (
        <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-synergy-light-blue text-white">
          Aktuell
        </span>
      )}
      {canSetCurrent && (
        <button
          type="button"
          disabled={isLoading}
          onClick={() =>
            updateSubmit({
              _id: submitId,
              currentStepId: isCurrent ? null : stepId,
            })
          }
          className={
            isCurrent
              ? "text-xs text-gray-500 underline hover:text-gray-700 disabled:opacity-50"
              : "px-3 py-1 text-sm rounded-lg border border-synergy-light-blue text-synergy-light-blue hover:bg-synergy-light-blue hover:text-white disabled:opacity-50"
          }
        >
          {isCurrent ? "Nicht mehr aktuell" : "Als aktuellen Schritt setzen"}
        </button>
      )}
      {isError && (
        <span className="text-xs text-red-600">
          Das hat nicht geklappt. Bitte noch einmal versuchen.
        </span>
      )}
    </div>
  );
};

export default CurrentStepControl;
