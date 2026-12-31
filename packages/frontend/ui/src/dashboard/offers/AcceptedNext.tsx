"use client";

import { AdvanceStep, CustomerMailNotice } from "../steps/AdvanceStep";
import { useSetCurrentStep } from "../steps/useStepsPage";
import { useSubmitPage } from "../submits/detail/useSubmitPage";
import { orderStep } from "./orderStep";

/** After an acceptance: „weiter zu Auftragsannahme“, never by itself. */
export const AcceptedNext = ({ submitId }: { submitId: string }) => {
  const { submit, steps, maySetStep } = useSubmitPage(submitId);
  const change = useSetCurrentStep(submitId);
  const currentStepId = submit?.currentStepId
    ? String(submit.currentStepId)
    : null;
  const step = orderStep(steps ?? [], currentStepId);
  if (!maySetStep || !step) return <CustomerMailNotice change={change} />;
  const current = (steps ?? []).find(
    (other) => String(other._id) === currentStepId
  );
  return (
    <div className="border-t border-gray-200 pt-1">
      <AdvanceStep
        key={step.next._id}
        step={current ?? { title: step.current }}
        next={step.next}
        change={change}
        customerEmail={String(submit?.emailAddress ?? "")}
      />
    </div>
  );
};

export default AcceptedNext;
