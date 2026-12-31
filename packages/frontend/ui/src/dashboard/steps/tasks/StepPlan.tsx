"use client";

import {
  useGetStepPeopleQuery,
  usePlanStepMutation,
} from "@com.synergy/frontend-backend-dashboard/api/orderSteps";
import { useAccess } from "@com.synergy/frontend-backend-dashboard/meApi";
import { dueLabel } from "@com.synergy/frontend-backend-dashboard/orders/stepDue";
import { todayInVienna } from "@com.synergy/frontend-backend-dashboard/platform/inputs";
import { CalendarClock, Loader2 } from "lucide-react";
import { useState } from "react";
import { answerText } from "../../orders/answerText";
import { buttonClasses, inputClasses } from "../../shared/page/classes";
import { useT } from "../../shared/language/useT";

/** The form, only there while it is open: it loads whom one can choose. */
const PlanForm = ({
  submitId,
  step,
  onClose,
}: {
  submitId: string;
  step: any;
  onClose: () => void;
}) => {
  const t = useT();
  const stepId = String(step._id);
  const { data, isLoading, error } = useGetStepPeopleQuery({
    submitId,
    stepId,
  });
  const [planStep, saving] = usePlanStepMutation();
  const [dueDate, setDueDate] = useState<string>(step.dueDate ?? "");
  const [assigneeId, setAssigneeId] = useState<string>(
    step.assigneeId ? String(step.assigneeId) : ""
  );
  const people = data?.data.people ?? [];

  return (
    <form
      className="mt-3 rounded-lg bg-gray-50 p-3 sm:p-4"
      onSubmit={async (event) => {
        event.preventDefault();
        const result = await planStep({
          submitId,
          stepId,
          dueDate: dueDate || null,
          assigneeId: assigneeId || null,
        });
        if (!("error" in result)) onClose();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium text-gray-900">
          <span className="mb-1 block">{t("Zuständig")}</span>
          <select
            value={assigneeId}
            disabled={isLoading}
            onChange={(event) => setAssigneeId(event.target.value)}
            className={inputClasses}
          >
            <option value="">{t("Niemand")}</option>
            {people.map((person) => (
              <option key={person._id} value={person._id}>
                {person.name}
              </option>
            ))}
            {/* While the list loads, the choice must not look empty. */}
            {assigneeId &&
              !people.some((person) => person._id === assigneeId) && (
                <option value={assigneeId}>
                  {step.assigneeName ?? t("Bisherige Person")}
                </option>
              )}
          </select>
        </label>
        <label className="block text-sm font-medium text-gray-900">
          <span className="mb-1 block">{t("Bis wann")}</span>
          <input
            type="date"
            value={dueDate}
            onChange={(event) => setDueDate(event.target.value)}
            className={inputClasses}
          />
        </label>
      </div>
      <p className="mt-2 text-sm text-gray-600">
        {t(
          "Zur Wahl stehen das Büro und wer bei diesem Schritt dabei ist. Kunden sehen beides nicht."
        )}
      </p>
      {(error || saving.error) && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {t(answerText(saving.error ?? error))}
        </p>
      )}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button
          type="submit"
          disabled={saving.isLoading}
          className={buttonClasses("primary")}
        >
          {saving.isLoading && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          {t("Speichern")}
        </button>
        <button
          type="button"
          disabled={saving.isLoading}
          onClick={onClose}
          className={buttonClasses("secondary")}
        >
          {t("Abbrechen")}
        </button>
      </div>
    </form>
  );
};

/**
 * Who is responsible for a step and until when, in its head. Shows nothing
 * to people who may not see it.
 */
export const StepPlan = ({
  submitId,
  step,
  isDone,
}: {
  submitId: string;
  step: any;
  isDone: boolean;
}) => {
  const t = useT();
  const access = useAccess();
  const [isOpen, setIsOpen] = useState(false);
  // Without the right the fields are missing.
  if (!step || !Array.isArray(step.tasks)) return null;
  const mayEdit = access.contentCapabilities(step, "steps").edit;
  const due = isDone ? "" : dueLabel(step.dueDate, todayInVienna());
  const isLate = due.startsWith("Überfällig");
  if (!mayEdit && !step.assigneeName && !due) return null;

  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <CalendarClock
          className="h-5 w-5 shrink-0 text-gray-500"
          aria-hidden="true"
        />
        <span className="text-gray-900">
          {t("Zuständig:")} {step.assigneeName || t("noch niemand")}
        </span>
        {due && (
          <span
            className={isLate ? "font-semibold text-red-700" : "text-gray-700"}
          >
            {t(due)}
          </span>
        )}
        {mayEdit && !isOpen && (
          <button
            type="button"
            onClick={() => setIsOpen(true)}
            className={buttonClasses("quiet", "text-cyan-700")}
          >
            {t(
              step.assigneeName || step.dueDate
                ? "Ändern"
                : "Person und Frist festlegen"
            )}
          </button>
        )}
      </div>
      {isOpen && (
        <PlanForm
          submitId={submitId}
          step={step}
          onClose={() => setIsOpen(false)}
        />
      )}
    </div>
  );
};

export default StepPlan;
