"use client";

import { Question } from "../offers/fields";
import { stepDeleteQuestion } from "./stepDelete";
import type { DeleteStep } from "./useStepsPage";
import { useT } from "../shared/language/useT";

/** Asks in the page, right where the step is, before it is deleted. */
export const StepDeleteQuestion = ({ removal }: { removal: DeleteStep }) => {
  const t = useT();
  return (
    removal.asked && (
      <div className="mt-3">
        <Question
          variant="danger"
          confirm={t("Ja, löschen")}
          isBusy={removal.isDeleting}
          onConfirm={removal.confirm}
          onCancel={removal.cancel}
        >
          <span className="whitespace-pre-line">
            {t(
              stepDeleteQuestion(removal.asked.title, removal.asked.isCurrent)
            )}
          </span>
        </Question>
      </div>
    )
  );
};

export default StepDeleteQuestion;
