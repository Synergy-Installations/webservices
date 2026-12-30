"use client";

import { AdvanceStep } from "../steps/AdvanceStep";
import { useSetCurrentStep } from "../steps/useStepsPage";
import { useSubmitPage } from "../submits/detail/useSubmitPage";
import { orderStep } from "./orderStep";

/** After an acceptance: „weiter zu Auftragsannahme“, never by itself. */
export const AcceptedNext = ({ submitId }: { submitId: string }) => {
  const { submit, steps, maySetStep } = useSubmitPage(submitId);
  const change = useSetCurrentStep(submitId);
  const step = orderStep(
    steps ?? [],
    submit?.currentStepId ? String(submit.currentStepId) : null
  );
  if (!maySetStep || !step) return null;
  return (
    <div className="border-t border-gray-200 pt-1">
      <AdvanceStep
        key={step.next._id}
        title={step.current}
        next={step.next}
        change={change}
      />
    </div>
  );
};

export default AcceptedNext;
