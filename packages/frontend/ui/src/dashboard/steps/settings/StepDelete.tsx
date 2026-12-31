"use client";
import { Trash2 } from "lucide-react";
import { useRouter } from "@com.synergy/frontend-shared-internationalization/routing";
import { useGetSubmitQuery } from "@com.synergy/frontend-backend-dashboard/submitApi";
import { ActionButton, ProblemText } from "../../offers/fields";
import { StepDeleteQuestion } from "../StepDeleteQuestion";
import { useDeleteStep } from "../useStepsPage";
import { useT } from "../../shared/language/useT";

/* eslint-disable-next-line */
export interface StepDeleteProps {
  submitId: string;
  stepId: string;
  title?: string | null;
}

/**
 * "Schritt löschen" at the end of the step's settings (also in „Mehr“ in
 * the list of steps and at the top of a step). Shown to who may
 * manage the step (the project's admin, "Rechte zuteilen" on the step); the
 * server checks it again. Asks first, then goes back to the steps list.
 */
export const StepDelete = ({ submitId, stepId, title }: StepDeleteProps) => {
  const t = useT();
  const router = useRouter();
  const { data: submit } = useGetSubmitQuery(submitId);
  const isCurrent =
    String((submit?.data as any)?.currentStepId ?? "") === stepId;
  const removal = useDeleteStep(submitId, () =>
    router.push(`/dashboard/submits/${submitId}/steps`)
  );

  return (
    <section className="mt-6 flex flex-col gap-2 rounded-lg border border-red-200 bg-red-50/40 p-4">
      <h3 className="text-base font-semibold text-red-700">
        {t("Schritt löschen")}
      </h3>
      <p className="text-sm text-gray-600">
        {t(
          `Löscht den Schritt mit seinem Chat und seinen Dateien für alle Teilnehmer. Im Änderungsprotokoll bleibt vermerkt, wer ihn gelöscht hat.${isCurrent ? " Das ist der aktuelle Schritt der Anfrage: Danach ist kein Schritt mehr aktiv." : ""}`
        )}
      </p>
      {removal.asked ? (
        <StepDeleteQuestion removal={removal} />
      ) : (
        <div>
          <ActionButton
            variant="danger"
            icon={Trash2}
            onClick={() => removal.ask({ stepId, title, isCurrent })}
          >
            {t("Schritt löschen")}
          </ActionButton>
        </div>
      )}
      <ProblemText>{t(removal.error)}</ProblemText>
    </section>
  );
};

export default StepDelete;
