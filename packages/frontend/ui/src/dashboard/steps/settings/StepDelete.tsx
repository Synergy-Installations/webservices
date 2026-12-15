"use client";
import { useState } from "react";
import { Trash2 } from "lucide-react";
import { useRouter } from "@com.synergy/frontend-shared-internationalization/routing";
import { useDeleteStepMutation } from "@com.synergy/frontend-backend-dashboard/stepApi";
import { useGetSubmitQuery } from "@com.synergy/frontend-backend-dashboard/submitApi";
import { stepDeleteQuestion } from "../stepDelete";

/* eslint-disable-next-line */
export interface StepDeleteProps {
  submitId: string;
  stepId: string;
  title?: string | null;
}

/**
 * "Schritt löschen" at the end of the step's settings. Shown to who may
 * manage the step (the project's admin, "Rechte zuteilen" on the step); the
 * server checks it again. Asks first, then goes back to the steps list.
 */
export const StepDelete = ({ submitId, stepId, title }: StepDeleteProps) => {
  const router = useRouter();
  const { data: submit } = useGetSubmitQuery(submitId);
  const isCurrent =
    String((submit?.data as any)?.currentStepId ?? "") === stepId;
  const [deleteStep, { isLoading }] = useDeleteStepMutation();
  const [error, setError] = useState<string | null>(null);

  const onDelete = async () => {
    if (isLoading) return;
    if (!window.confirm(stepDeleteQuestion(title, isCurrent))) return;
    setError(null);
    const result = await deleteStep({ submitId, stepId });
    if ("error" in result) {
      const message = (result.error as { data?: { error?: unknown } })?.data
        ?.error;
      setError(
        typeof message === "string" && message !== "Not found"
          ? message
          : "Der Schritt konnte nicht gelöscht werden. Bitte die Seite neu laden."
      );
      return;
    }
    router.push(`/dashboard/submits/${submitId}/steps`);
  };

  return (
    <section className="mt-6 flex flex-col gap-2 rounded-lg border border-red-200 bg-red-50/40 p-4">
      <h3 className="text-base font-semibold text-red-700">Schritt löschen</h3>
      <p className="text-sm text-gray-600">
        Löscht den Schritt mit seinem Chat und seinen Dateien für alle
        Teilnehmer. Im Änderungsprotokoll bleibt vermerkt, wer ihn gelöscht hat.
        {isCurrent &&
          " Das ist der aktuelle Schritt der Anfrage: Danach ist kein Schritt mehr aktiv."}
      </p>
      <div>
        <button
          type="button"
          onClick={onDelete}
          disabled={isLoading}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-300 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          {isLoading ? "Wird gelöscht …" : "Schritt löschen"}
        </button>
      </div>
      {error && (
        <p className="text-sm text-red-600" role="alert">
          {error}
        </p>
      )}
    </section>
  );
};

export default StepDelete;
